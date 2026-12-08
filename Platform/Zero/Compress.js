const Fs = require("node:fs");
const Path = require("node:path");

// Base-3 ARX name: 0→A 1→R 2→X 3→AA 4→AR ...
const Arx = function (N) {
  const C = "ARX";
  let R = "", M = N + 1;
  while (M > 0) { M--; R = C[M % 3] + R; M = Math.floor(M / 3); }
  return R;
};

// JS keywords and browser globals — never rename these
const Reserved = new Set([
  "break","case","catch","class","const","continue","debugger","default","delete",
  "do","else","export","extends","finally","for","function","if","import","in",
  "instanceof","let","new","null","return","static","super","switch","this","throw",
  "true","false","try","typeof","undefined","var","void","while","with","yield",
  "async","await","of","from","get","set","target","arguments","eval",
  // globals
  "window","document","navigator","console","fetch","crypto","URL","Blob","File",
  "FileReader","FormData","Headers","Request","Response","ReadableStream","WritableStream",
  "TextDecoder","TextEncoder","URLSearchParams","AbortController","AbortSignal",
  "Uint8Array","Int8Array","Uint16Array","Int16Array","Uint32Array","Int32Array",
  "Float32Array","Float64Array","ArrayBuffer","DataView","SharedArrayBuffer",
  "Promise","Proxy","Reflect","Symbol","Map","Set","WeakMap","WeakSet","WeakRef",
  "Error","TypeError","RangeError","ReferenceError","SyntaxError","URIError",
  "EvalError","AggregateError","DOMException",
  "Object","Array","Function","String","Number","Boolean","BigInt","RegExp","Date",
  "Math","JSON","Intl","Atomics","performance","queueMicrotask",
  "setTimeout","setInterval","clearTimeout","clearInterval","requestAnimationFrame",
  "cancelAnimationFrame","queueMicrotask","structuredClone","crypto",
  "indexedDB","IDBKeyRange","IDBTransaction","IDBDatabase","IDBRequest",
  "IDBObjectStore","IDBCursor","IDBIndex","IDBOpenDBRequest",
  "localStorage","sessionStorage","location","history","screen","innerWidth",
  "innerHeight","devicePixelRatio","orientation","matchMedia","visualViewport",
  "MutationObserver","ResizeObserver","IntersectionObserver","PerformanceObserver",
  "addEventListener","removeEventListener","dispatchEvent","postMessage",
  "atob","btoa","encodeURIComponent","decodeURIComponent","encodeURI","decodeURI",
  "parseInt","parseFloat","isNaN","isFinite","NaN","Infinity",
  "Event","CustomEvent","MouseEvent","KeyboardEvent","TouchEvent","WheelEvent",
  "PointerEvent","InputEvent","FocusEvent","MessageEvent","ErrorEvent",
  "ProgressEvent","CloseEvent","BeforeUnloadEvent","HashChangeEvent","PopStateEvent",
  "StorageEvent","SecurityPolicyViolationEvent","PromiseRejectionEvent",
  "EventTarget","HTMLElement","Element","Node","NodeList","DocumentFragment",
  "HTMLCanvasElement","HTMLInputElement","HTMLTextAreaElement","HTMLSelectElement",
  "HTMLFormElement","HTMLAnchorElement","HTMLButtonElement","HTMLImageElement",
  "HTMLScriptElement","HTMLStyleElement","HTMLLinkElement","HTMLMetaElement",
  "HTMLTitleElement","HTMLBodyElement","HTMLHeadElement","HTMLHtmlElement",
  "HTMLDivElement","HTMLSpanElement","HTMLParagraphElement","HTMLHeadingElement",
  "HTMLUListElement","HTMLOListElement","HTMLLIElement","HTMLTableElement",
  "HTMLVideoElement","HTMLAudioElement","HTMLMediaElement","HTMLSourceElement",
  "HTMLIFrameElement","HTMLObjectElement","HTMLEmbedElement",
  "getComputedStyle","getSelection","scrollTo","scrollBy","scroll","focus","blur",
  "alert","confirm","prompt","print","open","close",
  "WebAssembly","WebSocket","Worker","ServiceWorker","SharedWorker",
  "RTCPeerConnection","RTCSessionDescription","RTCIceCandidate",
  "AudioContext","AudioBuffer","AudioNode","GainNode","AnalyserNode","OscillatorNode",
  "WebGL2RenderingContext","WebGLRenderingContext","OffscreenCanvas",
  "module","exports","require","__dirname","__filename","process","global","Buffer",
  "Arx","ArxConsole",
]);

// Tokenize JS source into typed tokens
const Tokenize = function (Src) {
  const Tok = [];
  let I = 0;
  // Track last significant token type for regex detection
  let PrevSig = null;

  const IsRegexStart = function () {
    if (PrevSig === null) return true;
    return ["punct","keyword","op"].includes(PrevSig) &&
           ![")", "]", "++", "--"].includes(Tok[Tok.length - 1]?.val);
  };

  while (I < Src.length) {
    // Line comment
    if (Src[I] === "/" && Src[I+1] === "/") {
      let J = I + 2;
      while (J < Src.length && Src[J] !== "\n") J++;
      Tok.push({ t: "comment", v: Src.slice(I, J) });
      I = J; continue;
    }
    // Block comment
    if (Src[I] === "/" && Src[I+1] === "*") {
      let J = I + 2;
      while (J < Src.length && !(Src[J] === "*" && Src[J+1] === "/")) J++;
      Tok.push({ t: "comment", v: Src.slice(I, J + 2) });
      I = J + 2; continue;
    }
    // String literal
    if (Src[I] === '"' || Src[I] === "'") {
      const Q = Src[I]; let J = I + 1;
      while (J < Src.length) {
        if (Src[J] === "\\") { J += 2; continue; }
        if (Src[J] === Q) { J++; break; }
        J++;
      }
      const T = { t: "string", v: Src.slice(I, J) };
      Tok.push(T); PrevSig = "string";
      I = J; continue;
    }
    // Template literal — pass through unchanged
    if (Src[I] === "`") {
      let J = I + 1, D = 0;
      while (J < Src.length) {
        if (Src[J] === "\\" && D === 0) { J += 2; continue; }
        if (Src[J] === "$" && Src[J+1] === "{") { D++; J += 2; continue; }
        if (Src[J] === "}" && D > 0) { D--; J++; continue; }
        if (Src[J] === "`" && D === 0) { J++; break; }
        J++;
      }
      Tok.push({ t: "template", v: Src.slice(I, J) }); PrevSig = "string";
      I = J; continue;
    }
    // Regex literal — only if context implies regex
    if (Src[I] === "/" && Src[I+1] !== "/" && Src[I+1] !== "*") {
      const LastVal = Tok.filter(T => T.t !== "ws" && T.t !== "comment").slice(-1)[0]?.v;
      const RegexAfter = ["=","(","[",",","!","&","|","?",":","return","typeof",
                          "instanceof","in","void","delete","new","throw","case",
                          "{","}",";","~","^","+","-","*","%","**","<<",">>",">>>",
                          "&&","||","??","=>"].includes(LastVal) || PrevSig === null;
      if (RegexAfter) {
        let J = I + 1;
        while (J < Src.length) {
          if (Src[J] === "\\") { J += 2; continue; }
          if (Src[J] === "[") {
            J++;
            while (J < Src.length && Src[J] !== "]") { if (Src[J] === "\\") J++; J++; }
            J++; continue;
          }
          if (Src[J] === "/") { J++; break; }
          J++;
        }
        // flags
        while (J < Src.length && /[gimsuy]/.test(Src[J])) J++;
        Tok.push({ t: "regex", v: Src.slice(I, J) }); PrevSig = "regex";
        I = J; continue;
      }
    }
    // Number
    if (/[0-9]/.test(Src[I]) || (Src[I] === "." && /[0-9]/.test(Src[I+1]))) {
      let J = I;
      if (Src[J] === "0" && (Src[J+1] === "x" || Src[J+1] === "X")) {
        J += 2; while (/[0-9a-fA-F_]/.test(Src[J])) J++;
      } else if (Src[J] === "0" && (Src[J+1] === "b" || Src[J+1] === "B")) {
        J += 2; while (/[01_]/.test(Src[J])) J++;
      } else {
        while (/[0-9_.eE+\-]/.test(Src[J]) || Src[J] === "n") J++;
      }
      Tok.push({ t: "num", v: Src.slice(I, J) }); PrevSig = "num";
      I = J; continue;
    }
    // Identifier or keyword
    if (/[a-zA-Z_$]/.test(Src[I])) {
      let J = I; while (J < Src.length && /[\w$]/.test(Src[J])) J++;
      const V = Src.slice(I, J);
      const T = Reserved.has(V) ? "keyword" : "ident";
      Tok.push({ t: T, v: V });
      PrevSig = T;
      I = J; continue;
    }
    // Whitespace
    if (/\s/.test(Src[I])) {
      let J = I; while (J < Src.length && /\s/.test(Src[J])) J++;
      Tok.push({ t: "ws", v: Src.slice(I, J) });
      I = J; continue;
    }
    // Multi-char operators
    const Multi = ["**=",">>>=","<<=",">>=","&&=","||=","??=","...",
                   "===","!==",">>>","**","++","--","<=",">=","==","!=",
                   "&&","||","??","+=","-=","*=","/=","%=","&=","|=","^=","<<",">>","=>"];
    let found = false;
    for (const Op of Multi) {
      if (Src.startsWith(Op, I)) {
        Tok.push({ t: "op", v: Op }); PrevSig = "op";
        I += Op.length; found = true; break;
      }
    }
    if (found) continue;
    // Single char
    const Ch = Src[I];
    const T = "{}()[];,.:?~^&|!<>+-*/%=@".includes(Ch) ? "punct" : "op";
    Tok.push({ t: T, v: Ch }); PrevSig = T;
    I++;
  }
  return Tok;
};

// Find all user-defined identifiers: declared as var/let/const/function/parameter
// but NOT used as property names or object keys
const FindDeclarations = function (Tokens) {
  const Decls = new Set();
  const Sig = Tokens.filter(T => T.t !== "ws" && T.t !== "comment");

  for (let I = 0; I < Sig.length; I++) {
    const T = Sig[I];
    // var/let/const X, X=..., X;
    if (T.t === "keyword" && (T.v === "var" || T.v === "let" || T.v === "const")) {
      let J = I + 1;
      while (J < Sig.length) {
        const N = Sig[J];
        if (N.t === "ident") Decls.add(N.v);
        else if (N.t === "punct" && N.v === ",") { J++; continue; }
        else if (N.t === "punct" && (N.v === "{" || N.v === "[")) {
          // destructuring
          J++; continue;
        }
        else if (N.t === "keyword" || (N.t === "punct" && N.v === ";") ||
                 (N.t === "op" && (N.v === "=" || N.v === "=>" ))) break;
        else break;
        J++;
      }
    }
    // function Name( or function(
    if (T.t === "keyword" && T.v === "function") {
      let J = I + 1;
      if (Sig[J]?.t === "ident") { Decls.add(Sig[J].v); J++; }
      // parameters
      if (Sig[J]?.t === "punct" && Sig[J].v === "(") {
        J++;
        let Depth = 1;
        while (J < Sig.length && Depth > 0) {
          const P = Sig[J];
          if (P.t === "punct" && P.v === "(") Depth++;
          else if (P.t === "punct" && P.v === ")") { Depth--; if (!Depth) break; }
          else if (P.t === "ident" && Depth === 1) Decls.add(P.v);
          J++;
        }
      }
    }
    // Arrow: (X, Y) => or X =>
    if (T.t === "op" && T.v === "=>") {
      // params are before =>
      let J = I - 1;
      if (Sig[J]?.t === "punct" && Sig[J].v === ")") {
        J--;
        while (J >= 0 && !(Sig[J].t === "punct" && Sig[J].v === "(")) {
          if (Sig[J].t === "ident") Decls.add(Sig[J].v);
          J--;
        }
      } else if (Sig[J]?.t === "ident") {
        Decls.add(Sig[J].v);
      }
    }
    // catch (E)
    if (T.t === "keyword" && T.v === "catch") {
      let J = I + 1;
      if (Sig[J]?.t === "punct" && Sig[J].v === "(") {
        J++;
        if (Sig[J]?.t === "ident") Decls.add(Sig[J].v);
      }
    }
  }
  return Decls;
};

// Find identifiers used as property names (after . or before : in object)
const FindProperties = function (Tokens) {
  const Props = new Set();
  const Sig = Tokens.filter(T => T.t !== "ws" && T.t !== "comment");
  for (let I = 0; I < Sig.length; I++) {
    // After dot
    if (Sig[I].t === "punct" && Sig[I].v === "." && Sig[I+1]?.t === "ident") {
      Props.add(Sig[I+1].v);
    }
    // Object key: { Key: ...  or , Key:
    if (Sig[I].t === "ident" && Sig[I+1]?.t === "punct" && Sig[I+1].v === ":") {
      // Make sure we're in an object context (not ternary) by checking prev token
      const Prev = Sig[I-1];
      if (!Prev || (Prev.t === "punct" && (Prev.v === "{" || Prev.v === ","))) {
        Props.add(Sig[I].v);
      }
    }
  }
  return Props;
};

// Rebuild source from tokens, removing comments/whitespace, applying renames
const Rebuild = function (Tokens, Renames) {
  const Sig = Tokens.filter(T => T.t !== "ws" && T.t !== "comment");
  const Parts = [];
  for (let I = 0; I < Sig.length; I++) {
    const T = Sig[I];
    if (T.t === "ident" && Renames.has(T.v)) {
      Parts.push(Renames.get(T.v));
    } else {
      Parts.push(T.v);
    }
    // Add a space after keywords/idents when next token is also alpha (would merge)
    const Next = Sig[I+1];
    if (Next && /[\w$]/.test(T.v[T.v.length-1]) && /[\w$]/.test(Next.v[0])) {
      Parts.push(" ");
    }
    // Space before - when it would become -->
    if (T.v === "-" && Next?.v === "-" && I > 0 && /[\w$\]]/.test(Sig[I-1].v.slice(-1))) {
      // already handled by adjacent -- detection, but add space if ambiguous
    }
  }
  return Parts.join("");
};

const Compress = function (Source) {
  const Html = Fs.readFileSync(Source, "utf8");

  // Extract all plain <script> blocks (not type=...)
  const ScriptRe = /<script>\n?([\s\S]*?)<\/script>/g;
  const Blocks = [];
  let M;
  while ((M = ScriptRe.exec(Html)) !== null) {
    Blocks.push({ Start: M.index, End: M.index + M[0].length, Code: M[1] });
  }

  if (!Blocks.length) throw new Error("No script blocks found");

  // Process all blocks together (shared scope)
  const AllCode = Blocks.map(B => B.Code).join("\n");
  const Tokens = Tokenize(AllCode);
  const Decls = FindDeclarations(Tokens);
  const Props = FindProperties(Tokens);

  // Build rename map: declared identifiers that are not reserved, not properties
  const Candidates = [...Decls].filter(N => !Reserved.has(N) && !Props.has(N)).sort();
  const Renames = new Map();
  let Idx = 0;
  for (const Name of Candidates) Renames.set(Name, Arx(Idx++));

  console.log(`Renaming ${Renames.size} identifiers to ARX sequences`);
  for (const [From, To] of [...Renames.entries()].slice(0, 20)) {
    console.log(`  ${From} → ${To}`);
  }
  if (Renames.size > 20) console.log(`  ... and ${Renames.size - 20} more`);

  // Now process each block individually (but with the shared map)
  const NewBlocks = Blocks.map(B => {
    const Tok = Tokenize(B.Code);
    return Rebuild(Tok, Renames);
  });

  // Reconstruct HTML
  let Out = Html;
  for (let I = Blocks.length - 1; I >= 0; I--) {
    const B = Blocks[I];
    Out = Out.slice(0, B.Start) + "<script>" + NewBlocks[I] + "</script>" + Out.slice(B.End);
  }


// XOR-encrypt CDN endpoints so they don't appear as plaintext in the bundle
const EncryptStrings = function (Html) {
  const Targets = [
    "https://raw.githubusercontent.com/{Repo}/{Ref}/{Path}",
    "https://fastly.jsdelivr.net/gh/{Repo}@{Ref}/{Path}",
    "https://cdn.jsdelivr.net/gh/{Repo}@{Ref}/{Path}",
    "https://gcore.jsdelivr.net/gh/{Repo}@{Ref}/{Path}",
    "chalantpowered/Stardew",
    "Latest.json",
  ];

  // 16-byte XOR key
  const Key = [67,108,99,55,122,80,113,247,88,165,201,34,77,120,43,91];

  const Xor = function (S) {
    const Bytes = Array.from(S, function (C, I) { return C.charCodeAt(0) ^ Key[I % Key.length]; });
    return btoa(String.fromCharCode.apply(null, Bytes));
  };

  // Tiny decoder injected as a script block before the first plain <script>
  const Decoder = "<script>const $K=[" + Key.join(",") + "];const $D=function(S){" +
    'return atob(S).split("").map(function(C,I){return String.fromCharCode(C.charCodeAt(0)^$K[I%$K.length])}).join("")' +
    "};</script>";

  // Inject before the first plain <script> (not <script type=...>)
  let Out = Html.replace("<script>", Decoder + "<script>");

  // Replace each target string literal with a $D(...) call
  for (const T of Targets) {
    const Quoted = JSON.stringify(T);
    const Enc = "$D(" + JSON.stringify(Xor(T)) + ")";
    Out = Out.split(Quoted).join(Enc);
  }

  return Out;
};

  return EncryptStrings(Out);
};

if (require.main === module) {
  const Root = Path.resolve(__dirname, "..", "..");
  const Src = Path.join(Root, "Platform", "Dist", "Launcher.html");
  const Dst = process.argv[2] || Path.join(Root, "Platform", "Dist", "Launcher.min.html");
  const Out = Compress(Src);
  Fs.writeFileSync(Dst, Out);
  const Orig = Fs.statSync(Src).size;
  console.log(`${Dst}: ${Orig} → ${Out.length} bytes (${((1 - Out.length / Orig) * 100).toFixed(1)}% reduction)`);
}

module.exports = Compress;
