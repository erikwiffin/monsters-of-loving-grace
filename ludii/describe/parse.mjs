// A parser for Ludii game descriptions (.lud) that, unlike Ludii's own
// compiler, keeps what a reader needs: define names unexpanded, and comments.
//
// Nodes:
//   { t: 'list',  items, line }      (head arg ...)
//   { t: 'set',   items, line }      { a b ... }
//   { t: 'str',   v }                "text"
//   { t: 'num',   v }                3, -100, 1.5
//   { t: 'sym',   v }                Mover, True, +, >=
//   { t: 'range', from, to }         0..59
//   { t: 'param', n }                #1
//   { t: 'named', name, value }      count:3, if:(...)
//   { t: 'opt',   v }                <Players:num>, <3>
//   { t: 'angle', node }             <(start ...)>
//
// A comment after code on the same line becomes the `comment` of the innermost
// list that was opened on that line and is still open; failing that, of the
// last node completed on that line. Comment lines on their own become the `doc`
// of the next node.

export function tokenize(src) {
  const toks = [];
  let line = 1;
  let i = 0;
  let pendingDoc = [];
  let codeOnLine = false;
  const push = (tok) => { tok.line = line; toks.push(tok); codeOnLine = true; };
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') { line++; i++; codeOnLine = false; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && src[i + 1] === '/') {
      const end = src.indexOf('\n', i);
      const text = src.slice(i + 2, end < 0 ? src.length : end).trim();
      toks.push({ k: codeOnLine ? 'trail' : 'doc', v: text, line });
      i = end < 0 ? src.length : end;
      continue;
    }
    if (c === '"') {
      const end = src.indexOf('"', i + 1);
      push({ k: 'str', v: src.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    if (c === '(' || c === ')' || c === '{' || c === '}') { push({ k: c }); i++; continue; }
    // <(  opens an option body; )> closes one; <Name:arg> and <3> are option slots.
    if (c === '<' && src[i + 1] === '(') { push({ k: '<(' }); i += 2; continue; }
    if (c === '>' && toks.length && toks[toks.length - 1].k === ')' && src[i - 1] === ')') {
      toks[toks.length - 1].k = ')>';
      i++;
      continue;
    }
    const slot = /^<([A-Za-z0-9_:]+)>/.exec(src.slice(i, i + 64));
    if (slot) { push({ k: 'opt', v: slot[1] }); i += slot[0].length; continue; }
    const word = /^[^\s(){}"]+/.exec(src.slice(i))[0];
    push({ k: 'word', v: word });
    i += word.length;
  }
  return toks;
}

function atom(v) {
  let m;
  if ((m = /^(-?\d+)\.\.(-?\d+)$/.exec(v))) return { t: 'range', from: +m[1], to: +m[2] };
  if (/^-?\d+(\.\d+)?$/.test(v)) return { t: 'num', v: +v };
  if ((m = /^#(\d+)$/.exec(v))) return { t: 'param', n: +m[1] };
  return { t: 'sym', v };
}

export function parse(src) {
  const toks = tokenize(src);
  let p = 0;
  let doc = [];
  const open = [];        // lists currently open, innermost last
  let lastDone = null;    // the last node completed

  function node() {
    const tok = toks[p++];
    let n;
    if (tok.k === '(' || tok.k === '<(') {
      n = { t: 'list', items: [], line: tok.line };
      open.push(n);
      while (toks[p].k !== ')' && toks[p].k !== ')>') item(n.items);
      p++;
      open.pop();
      if (tok.k === '<(') n = { t: 'angle', node: n, line: tok.line };
    } else if (tok.k === '{') {
      n = { t: 'set', items: [], line: tok.line };
      open.push(n);
      while (toks[p].k !== '}') item(n.items);
      p++;
      open.pop();
    } else if (tok.k === 'str') n = { t: 'str', v: tok.v };
    else if (tok.k === 'opt') n = { t: 'opt', v: tok.v };
    else if (tok.k === 'word') {
      const named = /^([A-Za-z][A-Za-z0-9]*):(.*)$/.exec(tok.v);
      if (named && !/^\d/.test(tok.v)) {
        let value;
        if (named[2] !== '') value = atom(named[2]);
        else value = node();
        n = { t: 'named', name: named[1], value };
      } else n = atom(tok.v);
    } else throw new Error(`Unexpected ${tok.k} on line ${tok.line}`);
    n.line ??= tok.line;
    lastDone = n;
    return n;
  }

  // Reads one item into `into`, attaching any comments met on the way.
  function item(into) {
    while (p < toks.length && (toks[p].k === 'doc' || toks[p].k === 'trail')) {
      const c = toks[p++];
      if (c.k === 'doc') { doc.push(c.v); continue; }
      const host = [...open].reverse().find((n) => n.line === c.line) ?? (lastDone && lastDone.line === c.line ? lastDone : null);
      if (host) host.comment = host.comment ? `${host.comment} ${c.v}` : c.v;
    }
    if (p >= toks.length || [')', ')>', '}'].includes(toks[p].k)) return;
    const myDoc = doc.length ? doc.join(' ') : null;
    doc = [];
    const n = node();
    if (myDoc) n.doc = myDoc;
    into.push(n);
  }

  const top = [];
  while (p < toks.length) item(top);
  return top;
}

// ---------------------------------------------------------------- helpers

export const head = (n) => (n && n.t === 'list' && n.items.length ? n.items[0] : null);
// The name a list is called by: a ludeme (sym) or a define ("str").
export const callee = (n) => {
  const h = head(n);
  return h && (h.t === 'sym' || h.t === 'str') ? h.v : null;
};
export const isCall = (n, name) => callee(n) === name;
export const args = (n) => (n.t === 'list' ? n.items.slice(1) : []);
export const positional = (n) => args(n).filter((a) => a.t !== 'named');
export const named = (n, name) => args(n).find((a) => a.t === 'named' && a.name === name)?.value;

// Prints a node back as Ludii source, on one line.
export function show(n) {
  switch (n.t) {
    case 'list': return `(${n.items.map(show).join(' ')})`;
    case 'set': return `{${n.items.map(show).join(' ')}}`;
    case 'str': return `"${n.v}"`;
    case 'num': return String(n.v);
    case 'sym': return n.v;
    case 'range': return `${n.from}..${n.to}`;
    case 'param': return `#${n.n}`;
    case 'named': return `${n.name}:${show(n.value)}`;
    case 'opt': return `<${n.v}>`;
    case 'angle': return `<${show(n.node)}>`;
    default: return '?';
  }
}

// Calls f on every node, depth first, with its parent.
export function walk(n, f, parent = null) {
  if (f(n, parent) === false) return;
  if (n.t === 'list' || n.t === 'set') for (const c of n.items) walk(c, f, n);
  else if (n.t === 'named') walk(n.value, f, n);
  else if (n.t === 'angle') walk(n.node, f, n);
}
