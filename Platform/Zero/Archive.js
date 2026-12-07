const Archive = (function () {
  const Decoder = new TextDecoder("utf-8", { fatal: true });
  const Block = 512;
  const Sweep = 4194304;

  const Text = function (Buffer, Offset, Length) {
    let End = Offset;
    while (End < Offset + Length && Buffer[End] !== 0) End++;
    return Decoder.decode(Buffer.subarray(Offset, End));
  };

  const Octal = function (Buffer, Offset, Length, Field) {
    const Value = Text(Buffer, Offset, Length).trim();
    if (!/^[0-7]+$/.test(Value)) throw new Error("Invalid tar " + Field + ": " + JSON.stringify(Value));
    const Parsed = Number.parseInt(Value, 8);
    if (!Number.isSafeInteger(Parsed) || Parsed < 0) throw new Error("Tar " + Field + " is out of range");
    return Parsed;
  };

  const Parse = async function (Source) {
    const Entries = [];
    const Seen = new Set();
    const Total = Source.size;
    let Position = 0;
    let Ended = false;
    while (Position + Block <= Total) {
      const Header = new Uint8Array(await Source.slice(Position, Position + Block).arrayBuffer());
      if (Header.every(function (Byte) { return Byte === 0; })) {
        Ended = true;
        break;
      }
      const Stored = Octal(Header, 148, 8, "checksum");
      let Sum = 0;
      for (let Index = 0; Index < Block; Index++) Sum += Index >= 148 && Index < 156 ? 32 : Header[Index];
      if (Stored !== Sum) throw new Error("Tar checksum mismatch at byte " + Position);
      const Name = Text(Header, 0, 100);
      const Prefix = Text(Header, 345, 155);
      const Full = Prefix ? Prefix + "/" + Name : Name;
      const Size = Octal(Header, 124, 12, "size");
      const Type = Header[156];
      const IsFile = Type === 0 || Type === 48;
      const IsFolder = Type === 53;
      if (!IsFile && !IsFolder) throw new Error("Unsupported tar entry type " + Type + " for " + Full);
      if (IsFolder && Size !== 0) throw new Error("Tar directory has data: " + Full);
      if (IsFile && Full.endsWith("/")) throw new Error("Tar file has a directory path: " + Full);
      const Path = Full.endsWith("/") ? Full.slice(0, -1) : Full;
      const Segments = Path.split("/");
      if (!Path || Path.startsWith("/") || Path.includes("\\") || Segments.some(function (Part) { return !Part || Part === "." || Part === ".."; })) {
        throw new Error("Unsafe tar path: " + JSON.stringify(Full));
      }
      if (Seen.has(Path)) throw new Error("Duplicate tar path: " + JSON.stringify(Path));
      Seen.add(Path);
      const Start = Position + Block;
      const End = Start + Size;
      const Next = Start + Math.ceil(Size / Block) * Block;
      if (!Number.isSafeInteger(Next) || End > Total || Next > Total) throw new Error("Truncated tar entry: " + Full);
      Entries.push({ Path: Path, Folder: IsFolder, Start: Start, End: End });
      Position = Next;
    }
    if (!Ended) throw new Error("Tar archive has no complete end marker");
    for (let From = Position; From < Total; From += Sweep) {
      const Tail = new Uint8Array(await Source.slice(From, Math.min(Total, From + Sweep)).arrayBuffer());
      if (Tail.some(function (Byte) { return Byte !== 0; })) throw new Error("Tar archive contains data after its end marker");
    }
    return Entries;
  };

  const Extract = async function (Source, Prefix, Writer, Step) {
    const Entries = await Parse(Source);
    let Count = 0;
    for (const Entry of Entries) {
      const Target = Entry.Path.startsWith("__prefs__/") ? "/libsdl/saves/" + Entry.Path.slice(10) : Prefix + Entry.Path;
      if (Entry.Folder) {
        Writer.Folder(Target);
      } else {
        Writer.File(Target, new Uint8Array(await Source.slice(Entry.Start, Entry.End).arrayBuffer()));
        Count++;
      }
      if (Step) await Step(Entry.End - Entry.Start);
    }
    return Count;
  };

  return { Parse: Parse, Extract: Extract };
})();

if (typeof module !== "undefined") module.exports = Archive;
