/* P4 Math Primes and Factor Engine (with precomputed prime cache) */
const MathNinjaEngine = (() => {
  function isPrime(n) {
    if (n <= 1) return false;
    if (n <= 3) return true;
    if (n % 2 === 0 || n % 3 === 0) return false;
    for (let i = 5; i * i <= n; i += 6) {
      if (n % i === 0 || n % (i + 2) === 0) return false;
    }
    return true;
  }

  function buildPrimesUpTo(max) {
    const list = [];
    for (let i = 2; i <= max; i++) {
      if (isPrime(i)) list.push(i);
    }
    return list;
  }

  const PRIMES_CACHE = {
    1: buildPrimesUpTo(20),
    2: buildPrimesUpTo(50),
    3: buildPrimesUpTo(100)
  };

  const TRICKY_COMPOSITES = [9, 15, 21, 25, 27, 33, 35, 39, 45, 49, 51, 57, 63, 65, 69, 77, 85, 87, 91, 93, 95];

  function getFactorReason(n) {
    if (n === 1) return "1 既不是質數，也不是合成數！";
    for (let i = 2; i <= Math.sqrt(n); i++) {
      if (n % i === 0) {
        return `${n} = ${i} × ${n / i} (有多於 2 個因數)`;
      }
    }
    return `${n} 是質數！`;
  }

  function generateNumber(diffLevel) {
    let min = 1, max = 20;
    if (diffLevel === 2) { min = 2; max = 50; }
    if (diffLevel === 3) { min = 2; max = 100; }

    // 7% 機會出 1 號炸彈
    if (Math.random() < 0.07) return 1;

    // 60% 機會直接出質數（使用預先快取質數表）
    if (Math.random() < 0.60) {
      const primesInRange = PRIMES_CACHE[diffLevel] || PRIMES_CACHE[1];
      if (primesInRange.length > 0) {
        return primesInRange[Math.floor(Math.random() * primesInRange.length)];
      }
    }

    // 常見易錯奇數合成數
    const eligible = TRICKY_COMPOSITES.filter(x => x <= max && x >= min);
    if (eligible.length > 0 && Math.random() < 0.7) {
      return eligible[Math.floor(Math.random() * eligible.length)];
    }

    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  return {
    isPrime,
    getFactorReason,
    generateNumber
  };
})();

// 答對率 = 斬中質數 / (斬中質數 + 誤切合成數 + 誤切 1)。
// 漏斬、時鐘、扣時炸彈不計。分母為 0 時回傳空字串，不回傳 0%。
function computeCutAccuracy(primeHits, compositeMistakes, oneMistakes) {
  const primes = Math.max(0, Number(primeHits) || 0);
  const composites = Math.max(0, Number(compositeMistakes) || 0);
  const ones = Math.max(0, Number(oneMistakes) || 0);
  const denominator = primes + composites + ones;
  if (denominator === 0) return '';
  const percent = (primes / denominator) * 100;
  const rounded = Math.round(percent * 10) / 10;
  const text = Math.abs(rounded - Math.round(rounded)) < 1e-9
    ? String(Math.round(rounded))
    : rounded.toFixed(1);
  return text + '%';
}
