const Config = {
  Motion: {
    Blank: 500,
    Appear: 600,
    Fade: 520,
    Dim: 520,
    Ramp: 200,
    Dissolve: 700,
    Pace: 2500
  },
  Product: "Stardew",
  Shipped: "26.12.1",
  Source: {
    Repo: "chalantpowered/Stardew",
    Branch: "main",
    Manifest: "Latest.json",
    Hosts: [
      { Name: "Raw", Template: "https://raw.githubusercontent.com/{Repo}/{Ref}/{Path}", Bust: true },
      { Name: "Fastly", Template: "https://fastly.jsdelivr.net/gh/{Repo}@{Ref}/{Path}", Bust: false },
      { Name: "Jsdelivr", Template: "https://cdn.jsdelivr.net/gh/{Repo}@{Ref}/{Path}", Bust: false },
      { Name: "Gcore", Template: "https://gcore.jsdelivr.net/gh/{Repo}@{Ref}/{Path}", Bust: false }
    ],
    Key: { kty: "EC", crv: "P-256", x: "yefO7EUkUjMpjh1C6wMb0zclFwRgCDBQOiRx-Yv1wiE", y: "9KcvbQdyTI_Y9W8PrUTzvU-KEMkKtMs8DkPu4Bpagek" }
  },
  Net: {
    Rounds: 3,
    Backoff: 800,
    Check: 6000,
    Connect: 10000,
    Stall: 15000,
    Parallel: 4,
    Watchdog: 120000,
    Limit: 33554432
  },
  Phases: {
    Check: [0, 0.04],
    Download: [0.04, 0.8],
    Start: [0.8, 0.84],
    Extract: [0.84, 1]
  },
  Store: {
    Database: "StardewLauncher",
    Table: "Builds",
    Release: "Current",
    Saves: "stardew-saves"
  },
  Errors: {
    Log: "StardewErrors",
    Table: "StardewErrorCodes",
    Keep: 50,
    Codes: {
      E1: "No network, and nothing is saved on this device yet.",
      E2: "The release is not published: every source answered 404.",
      E3: "The sources refused the request: blocked or rate-limited (403 or 429).",
      E4: "The sources did not answer: timeouts, server errors or a network problem.",
      E5: "A release manifest failed its signature check, so it was not trusted and nothing was opened.",
      E6: "The release manifest is malformed or belongs to another product.",
      E7: "A download was damaged: it did not match its signed checksum, so it was thrown away.",
      E8: "No source delivered a release file.",
      E9: "A saved file on this device is damaged, and nothing newer could be fetched.",
      E10: "This browser is missing something the launcher needs. The log entry lists what.",
      E11: "Unexpected launcher error. The log entry has the detail.",
      E12: "The release downloaded and verified, but the game could not be started.",
      E13: "The launcher stopped making progress and gave up waiting."
    }
  }
};

if (typeof module !== "undefined") module.exports = Config;
