const API_BASES = [
  "https://external-api.kalshi.com/trade-api/v2",
  "https://api.elections.kalshi.com/trade-api/v2"
];

async function getJson(path) {
  let lastError;
  for (const base of API_BASES) {
    try {
      const response = await fetch(base + path, {
        headers: { Accept: "application/json" },
        cache: "no-store"
      });
      if (!response.ok) throw new Error("Kalshi API returned HTTP " + response.status);
      return await response.json();
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error("Both Kalshi public API addresses failed from this browser. This may be a cross-origin browser restriction. Details: " + (lastError?.message || "request failed"));
}

export async function loadCurrentBtc15mMarket() {
  const params = new URLSearchParams({
    series_ticker: "KXBTC15M",
    status: "open",
    limit: "20"
  });
  const data = await getJson("/markets?" + params.toString());
  const now = Date.now();
  const candidates = (data.markets || [])
    .filter(m => m.ticker && m.close_time && Date.parse(m.close_time) > now)
    .sort((a, b) => Date.parse(a.close_time) - Date.parse(b.close_time));

  if (!candidates.length) {
    throw new Error("No currently open KXBTC15M market was returned by Kalshi.");
  }

  const market = candidates.find(m =>
    !m.open_time || Date.parse(m.open_time) <= now
  ) || candidates[0];

  return market;
}

export async function loadMarketOrderbook(ticker) {
  return getJson("/markets/" + encodeURIComponent(ticker) + "/orderbook");
}

export async function loadMarketTrades(ticker, limit = 100) {
  const params = new URLSearchParams({
    ticker,
    limit: String(limit)
  });
  return getJson("/markets/trades?" + params.toString());
}

export function summarizeOrderbook(orderbook) {
  const book = orderbook.orderbook_fp || orderbook.orderbook || {};
  const yes = (book.yes_dollars || []).map(([price, size]) => ({
    price: Number(price), size: Number(size)
  })).sort((a, b) => a.price - b.price);
  const no = (book.no_dollars || []).map(([price, size]) => ({
    price: Number(price), size: Number(size)
  })).sort((a, b) => a.price - b.price);

  return {
    yes,
    no,
    yesBid: yes.length ? yes[yes.length - 1].price : null,
    noBid: no.length ? no[no.length - 1].price : null,
    // In a binary market, the opposite-side bid implies the ask.
    yesAsk: no.length ? 1 - no[no.length - 1].price : null,
    noAsk: yes.length ? 1 - yes[yes.length - 1].price : null
  };
}
