# Grok: switch on exchange buys and sells

This is the instruction for the assistant that puts this project online. Please do all of it, then run the check at the end. The code is already written. Do not rewrite it.

## What the owner should see

- **Trades** (the green card and the Trades page): a list of ELON buys and sells with the exchange name, filled in within a few seconds of opening the page.
- **Exchanges** page: MEXC, Gate, KuCoin, LBank, HTX, BingX, Crypto.com, DEX and Birdeye, with numbers under Traded, Buys and Sells.

## What to do

1. **Use every file in this project as it is.** Replace the old files completely. Do not keep old copies of `src/lib/live-feed.ts`, `src/lib/cex-ws.js`, `src/lib/mission-app.js` or `src/components/mission-shell.tsx`, and do not drop these new files:
   - `src/lib/venue-tally.js` counts buys and sells for each exchange
   - `src/lib/mexc-deals.js` reads MEXC's live trades
2. **Install, because some packages changed:** `npm install`
3. **Publish the full app, with its server.** Use `npm run build` (or `npm run dev` for the preview). Do **not** publish `npm run build:site` or the `dist-site` folder. That version has no server, and browsers are not allowed to read most exchanges directly.
4. **Keep the server routes working:** `/api/live`, `/api/spot` and `/api/launch`. The trades and the counts come from `/api/live`.
5. **Put the keys back on the server.** They were left out of this zip on purpose, because a zip can be shared. Set them as server secrets, or in a `.env` file at the top of the project. If this project already had them, keep the old values.

   | Name | What it is for | Without it |
   |---|---|---|
   | `BIRDEYE_API_KEY` | Solana buys and sells | The Birdeye row uses DexScreener totals, and no Solana trades show on the tape |
   | `ETHERSCAN_KEY` | Ethereum trades and burns | Fewer Ethereum trades and burns |

   MEXC, Gate, KuCoin, LBank, HTX, BingX and Crypto.com need **no key**.

   Never start a key's name with `VITE_`, never write a key into a file the browser loads, and never print one in a log or a reply.
6. **Let the server reach these addresses** if the host limits outgoing traffic: `api.mexc.com`, `api.kucoin.com`, `api.gateio.ws`, `api.lbkex.com`, `api.huobi.pro`, `open-api.bingx.com`, `api.crypto.com`, `api.coinex.com`, `openapi.digifinex.com`, `api.dexscreener.com`, `api.geckoterminal.com`, `public-api.birdeye.so`, `api.etherscan.io`.
7. **Let the page open these live connections** if there is a content security policy (`connect-src`): `wss://wbs-api.mexc.com`, `wss://api.gateio.ws`, `wss://www.lbkex.net`, `wss://socket.coinex.com`, `wss://stream.crypto.com`.

## Check it

Open `/api/live` on the published site. In the reply:

- `market.byVenue` should list several exchanges, each with `vol`, `buys` and `sells`. At least two exchanges other than `DEX` and `Birdeye` should have `buys` or `sells` above 0.
- `trades` should hold rows whose `source` is an exchange, such as `"MEXC"` or `"Gate"`.

| What you see | What it means | What to do |
|---|---|---|
| `/api/live` is missing, or shows a web page | The version with no server was published | Go back to step 3 |
| `byVenue` holds only `DEX` | The server cannot reach the exchanges, or they block its country | Look at step 6, then try another server region |
| One exchange is missing | It blocks this server, or had no ELON trades lately | Leave it. Its row shows a dash |
| `/api/live` is right but the page is not | An old page is saved in the browser | Publish again, then refresh the page fully |

Do not fill a gap with made-up numbers. A dash is the right answer when an exchange gives nothing.

## Good to know

- The counts start from each exchange's latest public trades and grow while the server runs, so they are low just after publishing. If the host restarts the server, counting starts again from the latest trades.
- They are the trades this app has seen, not the exchange's official total. The page says so. Please leave that line in.
- An exchange name on the tape only says where a trade took place. It is not a listing announcement or a partnership.

When you finish, tell the owner which exchanges show buys and sells and which do not.
