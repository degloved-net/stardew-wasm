const Saves = (function () {
  let Handle = null;

  const Base = function (Settings) {
    if (!Handle) Handle = Backend.Database({ Store: { Database: Settings.Store.Saves, Table: "Files" } });
    return Handle;
  };

  const Install = function (Settings) {
    const Store = Base(Settings);
    const Open = function (Name) {
      return {
        kind: "file",
        name: Name,
        getFile: async function () {
          const Value = await Store.Get(Name);
          return new Blob([Value || new Uint8Array(0)]);
        },
        createWritable: async function () {
          const Parts = [];
          return {
            write: async function (Data) {
              Parts.push(Data instanceof Uint8Array ? Data.slice() : new Uint8Array(Data));
            },
            close: async function () {
              await Store.Put(Name, new Blob(Parts));
            },
            abort: async function () {
              Parts.length = 0;
            }
          };
        }
      };
    };
    const Root = {
      kind: "directory",
      getFileHandle: async function (Name, Flags) {
        if (!(Flags && Flags.create) && (await Store.Get(Name)) === undefined) throw new DOMException("Not found", "NotFoundError");
        return Open(Name);
      },
      removeEntry: async function (Name) {
        await Store.Delete(Name);
      }
    };
    const Get = async function () {
      return Root;
    };
    try {
      Object.defineProperty(navigator.storage, "getDirectory", { value: Get, configurable: true, writable: true });
    } catch (Failure) {
      navigator.storage.getDirectory = Get;
    }
  };

  const Read = async function (Settings, Name) {
    const Value = await Base(Settings).Get(Name);
    if (Value === undefined) return null;
    return new Blob([Value]);
  };

  return { Install: Install, Read: Read };
})();

if (typeof module !== "undefined") module.exports = Saves;
