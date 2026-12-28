// shortcut: counted in memory per address, which stops simple floods; add a captcha if spam arrives from many addresses.
function rateLimit(max, windowMs) {
  const seen = new Map();
  return (ip) => {
    const now = Date.now();
    for (const [key, s] of seen) if (s.until < now) seen.delete(key);
    const s = seen.get(ip) || { count: 0, until: now + windowMs };
    s.count += 1;
    seen.set(ip, s);
    return s.count > max;
  };
}

module.exports = { rateLimit };
