// Vercel serverless proxy for Perplume's live market data.
//
// The static Perplume bundle calls its data action by POSTing
// `{ action: "getMarkets", args: {} }` to `/actions` (see vercel.json,
// which rewrites `/actions` to this function) and expects a JSON body of
// `{ data: <result> }`. This function reproduces the Muse artifact's
// `getMarkets` server action exactly: it reads Hyperliquid's public info
// API for the HIP-3 "xyz" dex (where the equity perps trade) server-side,
// so the live markets table keeps working on phones/networks that block
// direct browser fetches to third-party APIs.
//
// No dependencies, no API key. Node 18+ runtime (global fetch).

const TICKERS = [
  "TSLA",
  "NVDA",
  "AAPL",
  "MSFT",
  "GOOGL",
  "AMZN",
  "META",
  "HOOD",
  "COIN",
  "PLTR",
  "AMD",
  "MU",
  "INTC",
  "MSTR",
  "CRCL",
  "NFLX",
];

const EMPTY_STATS = {
  marketCount: 0,
  totalOpenInterestUsd: 0,
  topFundingApr: 0,
  topFundingTicker: null,
  positiveFundingCount: 0,
  maxLeverage: 0,
};

function toNum(value) {
  const n = typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isFinite(n) ? n : 0;
}

async function getMarkets() {
  try {
    const res = await fetch("https://api.hyperliquid.xyz/info", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "metaAndAssetCtxs",
        dex: "xyz",
      }),
    });
    if (!res.ok) {
      return {
        ok: false,
        error: `Hyperliquid API returned ${res.status}.`,
        asOf: null,
        markets: [],
        stats: EMPTY_STATS,
      };
    }
    const data = await res.json();
    if (!Array.isArray(data) || data.length < 2) {
      return {
        ok: false,
        error: "Hyperliquid API returned an unexpected shape.",
        asOf: null,
        markets: [],
        stats: EMPTY_STATS,
      };
    }
    const meta = data[0];
    const ctxs = data[1];
    const universe = Array.isArray(meta?.universe) ? meta.universe : [];

    const byTicker = new Map();
    universe.forEach((asset, i) => {
      const rawName = typeof asset?.name === "string" ? asset.name : "";
      const ticker = rawName.includes(":")
        ? (rawName.split(":")[1] ?? rawName)
        : rawName;
      if (!TICKERS.includes(ticker)) return;
      const ctx = ctxs[i];
      if (!ctx) return;
      const oracle = toNum(ctx.oraclePx);
      const mark = toNum(ctx.markPx);
      const funding = toNum(ctx.funding);
      const openInterest = toNum(ctx.openInterest);
      if (oracle <= 0 || mark <= 0) return;
      byTicker.set(ticker, {
        ticker,
        oracle,
        mark,
        basisBps: ((mark - oracle) / oracle) * 10_000,
        fundingApr: funding * 8_760 * 100,
        openInterestUsd: openInterest * mark,
        maxLeverage:
          typeof asset.maxLeverage === "number" ? asset.maxLeverage : 0,
      });
    });

    const markets = TICKERS.flatMap((t) => {
      const m = byTicker.get(t);
      return m ? [m] : [];
    });
    if (markets.length === 0) {
      return {
        ok: false,
        error: "No equity markets were returned by Hyperliquid.",
        asOf: null,
        markets: [],
        stats: EMPTY_STATS,
      };
    }

    const top = markets.reduce((best, m) =>
      m.fundingApr > best.fundingApr ? m : best,
    );
    return {
      ok: true,
      error: null,
      asOf: new Date().toISOString(),
      markets,
      stats: {
        marketCount: markets.length,
        totalOpenInterestUsd: markets.reduce(
          (sum, m) => sum + m.openInterestUsd,
          0,
        ),
        topFundingApr: top.fundingApr,
        topFundingTicker: top.ticker,
        positiveFundingCount: markets.filter((m) => m.fundingApr > 0).length,
        maxLeverage: markets.reduce((max, m) => Math.max(max, m.maxLeverage), 0),
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Could not reach Hyperliquid: ${err.message}`
          : "Could not reach Hyperliquid.",
      asOf: null,
      markets: [],
      stats: EMPTY_STATS,
    };
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed. POST an action call." });
    return;
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = null;
    }
  }
  const action = body && typeof body === "object" ? body.action : null;

  if (action !== "getMarkets") {
    res.status(404).json({ error: `Unknown action: ${String(action)}` });
    return;
  }

  const data = await getMarkets();
  // Short edge cache: the page polls every 15s, so 10s fresh + 20s
  // stale-while-revalidate keeps Hyperliquid load low without going stale.
  res.setHeader(
    "Cache-Control",
    "public, s-maxage=10, stale-while-revalidate=20",
  );
  res.status(200).json({ data });
}
