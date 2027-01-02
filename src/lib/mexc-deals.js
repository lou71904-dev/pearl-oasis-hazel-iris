/** MEXC sends its trades as packed bytes (protobuf). This reads just the trades out of one message: field 314 of the wrapper, then each deal's price, quantity, side and time. */
function fields(buf, see) {
  let i = 0;
  const varint = () => { let n = 0, k = 1; for (let j = 0; j < 10; j++) { if (i >= buf.length) throw new Error('short'); const b = buf[i++]; n += (b & 127) * k; if (b < 128) return n; k *= 128; } throw new Error('long'); };
  while (i < buf.length) {
    const tag = varint(), no = Math.floor(tag / 8), kind = tag % 8;
    if (kind === 0) see(no, varint());
    else if (kind === 2) { const len = varint(); if (i + len > buf.length) throw new Error('short'); see(no, buf.subarray(i, i + len)); i += len; }
    else if (kind === 1) i += 8;
    else if (kind === 5) i += 4;
    else throw new Error('kind');
  }
}
const text = (b) => new TextDecoder().decode(b);
export function mexcDeals(bytes) {
  const out = [];
  try {
    fields(bytes, (no, body) => {
      if (no !== 314 || !(body instanceof Uint8Array)) return;
      fields(body, (n2, deal) => {
        if (n2 !== 1 || !(deal instanceof Uint8Array)) return;
        const d = { price: '', quantity: '', side: 'buy', time: 0 };
        fields(deal, (f, v) => { if (f === 1) d.price = text(v); else if (f === 2) d.quantity = text(v); else if (f === 3) d.side = v === 2 ? 'sell' : 'buy'; else if (f === 4) d.time = v; });
        out.push(d);
      });
    });
  } catch { return []; }
  return out;
}
