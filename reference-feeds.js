const feeds = [
  {
    name: "Coinbase",
    url: "wss://advanced-trade-ws.coinbase.com",
    subscribe: { type: "subscribe", product_ids: ["BTC-USD"], channel: "ticker" },
    parse(message) {
      if (message.channel !== "ticker" || !Array.isArray(message.events)) return null;
      for (const event of message.events) {
        for (const ticker of event.tickers || []) {
          const price = Number(ticker.price);
          if (Number.isFinite(price) && price > 0) {
            return { source: "Coinbase", price, exchangeTime: ticker.time || message.timestamp || "" };
          }
        }
      }
      return null;
    }
  },
  {
    name: "Kraken",
    url: "wss://ws.kraken.com/v2",
    subscribe: { method: "subscribe", params: { channel: "ticker", symbol: ["BTC/USD"] } },
    parse(message) {
      if (message.channel !== "ticker" || !Array.isArray(message.data)) return null;
      const ticker = message.data[0];
      const price = Number(ticker?.last);
      if (Number.isFinite(price) && price > 0) {
        return { source: "Kraken", price, exchangeTime: ticker.timestamp || "" };
      }
      return null;
    }
  }
];

export function connectReferenceFeeds({ onPrice, onStatus, onRawMessage }) {
  const sockets = [];
  let stopped = false;

  for (const feed of feeds) {
    let retryDelay = 1500;
    let retryTimer = null;
    let socket = null;

    const connect = () => {
      if (stopped) return;
      onStatus(feed.name, "Connecting");
      try {
        socket = new WebSocket(feed.url);
        sockets.push(socket);
        socket.addEventListener("open", () => {
          retryDelay = 1500;
          socket.send(JSON.stringify(feed.subscribe));
          onStatus(feed.name, "Connected — waiting for price");
        });
        socket.addEventListener("message", event => {
          const receivedAt = new Date().toISOString();
          if (onRawMessage) onRawMessage({ source: feed.name, rawMessage: event.data, receivedAt });
          let message;
          try { message = JSON.parse(event.data); } catch { return; }
          const tick = feed.parse(message);
          if (tick) onPrice({ ...tick, receivedAt });
          if (message.type === "error" || message.error) {
            onStatus(feed.name, "Feed error: " + String(message.message || message.error).slice(0, 100));
          }
        });
        socket.addEventListener("close", () => {
          if (stopped) return;
          onStatus(feed.name, "Disconnected — retrying");
          retryTimer = setTimeout(connect, retryDelay);
          retryDelay = Math.min(retryDelay * 2, 15000);
        });
        socket.addEventListener("error", () => onStatus(feed.name, "Connection error"));
      } catch (error) {
        onStatus(feed.name, "Unavailable: " + error.message);
        retryTimer = setTimeout(connect, retryDelay);
        retryDelay = Math.min(retryDelay * 2, 15000);
      }
    };

    connect();
    sockets.push({ close: () => { if (retryTimer) clearTimeout(retryTimer); if (socket) socket.close(); } });
  }

  return () => {
    stopped = true;
    for (const socket of sockets) {
      try { socket.close(); } catch {}
    }
  };
}
