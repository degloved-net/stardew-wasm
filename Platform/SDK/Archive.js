const Test = require("node:test");
const Assert = require("node:assert/strict");
const Archive = require("../Zero/Archive.js");

const Header = function (Name, Size, Type) {
  const Buffer_ = Buffer.alloc(512);
  Buffer_.write(Name, 0, 100, "utf8");
  Buffer_.write("0000644\0", 100);
  Buffer_.write("0000000\0", 108);
  Buffer_.write("0000000\0", 116);
  Buffer_.write(Size.toString(8).padStart(11, "0") + "\0", 124);
  Buffer_.write("00000000000\0", 136);
  Buffer_.write("        ", 148);
  Buffer_.write(Type, 156);
  Buffer_.write("ustar\0" + "00", 257);
  let Sum = 0;
  for (const Byte of Buffer_) Sum += Byte;
  Buffer_.write(Sum.toString(8).padStart(6, "0") + "\0 ", 148);
  return Buffer_;
};

const Entry = function (Name, Data, Type) {
  const Body = Buffer.from(Data || "");
  const Padded = Buffer.alloc(Math.ceil(Body.length / 512) * 512);
  Body.copy(Padded);
  return Buffer.concat([Header(Name, Body.length, Type || "0"), Padded]);
};

const Make = function (Parts, Tail) {
  return new Blob([Buffer.concat(Parts.concat([Buffer.alloc(1024)])), Tail || Buffer.alloc(0)]);
};

Test("a valid archive parses files and folders", async function () {
  const Found = await Archive.Parse(Make([Entry("Content/", "", "5"), Entry("Content/A.txt", "hello"), Entry("Content/B.bin", "x".repeat(700))]));
  Assert.deepEqual(Found.map(function (Item) { return [Item.Path, Item.Folder, Item.End - Item.Start]; }), [["Content", true, 0], ["Content/A.txt", false, 5], ["Content/B.bin", false, 700]]);
});

Test("extract writes under the prefix and maps device preferences", async function () {
  const Seen = [];
  const Steps = [];
  const Count = await Archive.Extract(
    Make([Entry("Content/", "", "5"), Entry("Content/A.txt", "hello"), Entry("__prefs__/Prefs.xml", "p")]),
    "/libsdl/",
    { Folder: function (Path) { Seen.push(["Folder", Path]); }, File: function (Path, Bytes) { Seen.push(["File", Path, Buffer.from(Bytes).toString()]); } },
    function (Bytes) { Steps.push(Bytes); }
  );
  Assert.equal(Count, 2);
  Assert.deepEqual(Seen, [["Folder", "/libsdl/Content"], ["File", "/libsdl/Content/A.txt", "hello"], ["File", "/libsdl/saves/Prefs.xml", "p"]]);
  Assert.equal(Steps.length, 3);
});

Test("a damaged checksum is refused before anything is written", async function () {
  const Bad = Entry("A.txt", "hello");
  Bad[0] ^= 1;
  const Seen = [];
  await Assert.rejects(Archive.Extract(Make([Entry("Fine.txt", "ok"), Bad]), "/", { Folder: function () { Seen.push(1); }, File: function () { Seen.push(1); } }), /checksum/);
  Assert.equal(Seen.length, 0);
});

Test("unsafe, duplicate and truncated entries are refused", async function () {
  await Assert.rejects(Archive.Parse(Make([Entry("../Escape.txt", "x")])), /Unsafe/);
  await Assert.rejects(Archive.Parse(Make([Entry("/Abs.txt", "x")])), /Unsafe/);
  await Assert.rejects(Archive.Parse(Make([Entry("A\\B.txt", "x")])), /Unsafe/);
  await Assert.rejects(Archive.Parse(Make([Entry("A.txt", "x"), Entry("A.txt", "y")])), /Duplicate/);
  const Whole = Buffer.concat([Entry("A.txt", "x".repeat(2000)), Buffer.alloc(1024)]);
  await Assert.rejects(Archive.Parse(new Blob([Whole.subarray(0, 900)])), /Truncated|end marker/);
  await Assert.rejects(Archive.Parse(new Blob([Entry("Link", "", "2"), Buffer.alloc(1024)])), /Unsupported/);
});

Test("data after the end marker is refused", async function () {
  await Assert.rejects(Archive.Parse(Make([Entry("A.txt", "x")], Buffer.from("junk"))), /after its end marker/);
});

Test("an archive with no end marker is refused", async function () {
  await Assert.rejects(Archive.Parse(new Blob([Entry("A.txt", "x")])), /end marker/);
});
