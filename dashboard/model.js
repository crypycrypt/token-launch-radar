/* Launch Radar value model, radar-2. One file, run twice: by main.ts (node:vm) to write board.json,
   and by this page to draw the board, so every number on screen is the number the board states.
   No protocol name is special-cased anywhere: every row goes through the same functions.

   implied = TVL x categoryMultiple x momentum x runway x reach
     categoryMultiple  mcap/TVL of the snapshot's own live-token protocols in the same category,
                       log-median shrunk toward the all-category median (K pseudo-comps), so thin
                       categories borrow strength from the market as a whole.
     momentum          (1 + clamp(change_7d, -40, 80)/100) ^ 0.5
     runway            0.75 + 0.25 x min(days tracked with no token, 730) / 730
     reach             1 + 0.08 x ln(chains)
   band: the same product at the category's 25th and 75th percentile multiple. */
(function (root) {
  'use strict';
  var C = {
    shrink_k: 4, ratio_min: 0.01, ratio_max: 40,
    growth_floor: -40, growth_cap: 80, growth_power: 0.5,
    runway_floor: 0.75, runway_days: 730, unknown_age_days: 365,
    reach_weight: 0.08, community_share: 0.075, min_band_comps: 5
  };
  var EXCLUDED_CATEGORIES = ['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX'];
  var EXCHANGES = /^(binance|coinbase|bybit|kraken|bitget|okx|bitfinex|gemini)\b/i;
  var VERSIONED = /\s(v\d+(\.\d+)?|\d+\.\d+)$/i;
  var DERIVED = /\b(wrapped|staked|staking)\b/i;
  var L2 = /^(Arbitrum|Base|Optimism|Linea|Scroll|zkSync Era|Unichain|Mantle|Blast|Mode|Ink|Soneium|Polygon zkEVM|Taiko|Starknet)$/;
  var CHEAP = /^(Solana|Sui|Aptos|Sei|TON|Tron|Hyperliquid L1|Monad|Sonic|Berachain|Binance|Avalanche|Polygon|Plasma|Celo|xDai|Fantom|Near|Cardano|Ripple|Algorand|Stellar|Injective|Osmosis|Cosmos|Noble|Arc|Robinhood Chain|Katana|Flare)$/;

  function tokenRecorded(p) { return p.gecko_id != null || p.symbol != null; }
  /** Why a pre-token record is not a launch candidate (a product of a token that already trades), or null. */
  function derivativeReason(p) {
    if (p.category && EXCLUDED_CATEGORIES.indexOf(p.category) >= 0) return 'category ' + p.category;
    if (VERSIONED.test(p.name)) return 'versioned name';
    if (DERIVED.test(p.name)) return 'wrapped/staked product';
    if (EXCHANGES.test(p.name)) return 'exchange product';
    return null;
  }
  function clamp(x, lo, hi) { return x < lo ? lo : x > hi ? hi : x; }
  function quantile(sorted, q) {
    if (!sorted.length) return 0;
    var i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
  }
  function daysBetween(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5); }

  /** Category multiples from live-token comps: the market's own price of a dollar of TVL. */
  function categoryMultiples(protocols) {
    var byCat = {}, all = [];
    protocols.forEach(function (p) {
      if (!tokenRecorded(p) || !(p.mcap_usd > 0) || !(p.tvl_usd > 0)) return;
      var lr = Math.log(clamp(p.mcap_usd / p.tvl_usd, C.ratio_min, C.ratio_max));
      var k = p.category || 'Uncategorised';
      (byCat[k] = byCat[k] || []).push({ lr: lr, slug: p.slug, name: p.name, symbol: p.symbol, mcap: p.mcap_usd, tvl: p.tvl_usd });
      all.push(lr);
    });
    all.sort(function (a, b) { return a - b; });
    var g = { median: quantile(all, 0.5), p25: quantile(all, 0.25), p75: quantile(all, 0.75), n: all.length };
    var out = {};
    Object.keys(byCat).forEach(function (k) {
      var xs = byCat[k].map(function (c) { return c.lr; }).sort(function (a, b) { return a - b; });
      var n = xs.length, w = n / (n + C.shrink_k);
      var thin = n < C.min_band_comps;
      out[k] = {
        n: n,
        raw: Math.exp(quantile(xs, 0.5)),
        mult: Math.exp(w * quantile(xs, 0.5) + (1 - w) * g.median),
        lo: Math.exp(thin ? g.p25 : w * quantile(xs, 0.25) + (1 - w) * g.p25),
        hi: Math.exp(thin ? g.p75 : w * quantile(xs, 0.75) + (1 - w) * g.p75),
        comps: byCat[k].sort(function (a, b) { return b.mcap - a.mcap; }).slice(0, 6)
      };
    });
    return { byCategory: out, global: { n: g.n, mult: Math.exp(g.median), lo: Math.exp(g.p25), hi: Math.exp(g.p75) } };
  }

  /** Launch pressure 0-100: how loudly the record says a token is due (not part of value). */
  function pressure(tvl, growth, age) {
    var size = clamp((Math.log10(Math.max(tvl, 1)) - 6.7) / 2.6, 0, 1);
    var wait = clamp(age / 900, 0, 1), mom = clamp((growth + 15) / 40, 0, 1);
    return Math.round(100 * (0.45 * size + 0.3 * wait + 0.25 * mom));
  }

  function gasProfile(chain) {
    if (chain === 'Ethereum') return { tx: '$2-12', usd: 7, ticket: 2500, tier: 'L1 mainnet' };
    if (chain === 'Bitcoin') return { tx: '$1-6', usd: 3, ticket: 1500, tier: 'Bitcoin L1' };
    if (L2.test(chain)) return { tx: '<$0.15', usd: 0.1, ticket: 500, tier: 'Ethereum L2' };
    if (CHEAP.test(chain)) return { tx: '<$0.05', usd: 0.05, ticket: 300, tier: 'low-fee chain' };
    return { tx: '~$0.10-1', usd: 0.5, ticket: 500, tier: 'alt chain' };
  }
  function fmtUsd(v) {
    var a = Math.abs(v);
    return a >= 1e9 ? '$' + (v / 1e9).toFixed(2) + 'B' : a >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : a >= 1e4 ? '$' + (v / 1e3).toFixed(1) + 'k' : a >= 100 ? '$' + Math.round(v).toLocaleString('en-US') : '$' + v.toFixed(2);
  }

  var PLAYBOOKS = {
    vault: { label: 'Vault deposit', cats: /Risk Curators|Onchain Capital Allocator|Yield|Basis Trading|Leveraged Farming|Farm|Liquidity Manager|Staking Pool|Restaking|Collateral Markets|Governance Incentives|Stablecoin Wrapper|Insurance|Anchor BTC|Decentralized BTC|CeDeFi|Dual-Token Stablecoin|Partially Algorithmic/ },
    lending: { label: 'Supply & borrow', cats: /Lending|CDP|Uncollateralized/ },
    trade: { label: 'Trade & LP', cats: /Dexs|Derivatives|Prediction|Options|Perps|Launchpad|NFT|Bridge Aggregator|DEX Aggregator|Cross Chain/ },
    rwa: { label: 'RWA allocation', cats: /RWA|Treasury|Real World/ },
    chain: { label: 'Network activity', cats: /^Chain$|Payments|Oracle|Infrastructure|Services|Wallets|Interface|SoFi|Gaming|Developer/ }
  };
  function playbook(cat) {
    var k; for (k in PLAYBOOKS) if (PLAYBOOKS[k].cats.test(cat || '')) return k;
    return 'vault';
  }

  /** Farm plan: concrete steps, each with what it costs and how long it takes. */
  function farmPlan(r) {
    var chain = r.chains[0] || 'Ethereum', gas = gasProfile(chain), pb = playbook(r.category);
    var ticket = gas.ticket, more = r.chains.length > 1 ? ' (also on ' + r.chains.slice(1, 4).join(', ') + (r.chains.length > 4 ? ' +' + (r.chains.length - 4) : '') + ')' : '';
    var reward = fmtUsd(r.airdrop_per_1k * ticket / 1000);
    var S = [];
    function step(text, cost, time) { S.push({ text: text, cost: cost, time: time }); }
    step('Verify the official app and contracts for ' + r.name + ' on ' + chain + more + ' from its own docs and DefiLlama listing; bookmark it and use a fresh wallet that only holds farming capital.', '$0', '10 min');
    step('Bridge or buy ' + fmtUsd(ticket) + ' of the deposit asset onto ' + chain + ' (' + gas.tier + '); keep ~' + (gas.usd >= 1 ? '$40' : '$3') + ' of native gas for the entries and exits below.', gas.tx + ' per tx + bridge fee', '5-15 min');
    if (pb === 'vault') {
      step('Deposit into the ' + r.name + ' vault or strategy with the deepest TVL and the plainest collateral (stablecoin or ETH first); record the share-token balance as your position proof.', '1 approve + 1 deposit, ' + gas.tx + ' each', '5 min');
      step('Hold through at least two weekly epochs and top up once if 7-day TVL change stays above ' + Math.round(C.growth_floor / 4) + '%; points programs in this category tend to reward time-weighted balance, not one-off size.', 'idle capital only', '14+ days, 2 min/week');
    } else if (pb === 'lending') {
      step('Supply the base asset to ' + r.name + ', then borrow a stablecoin against it at a loan-to-value at most half the market maximum so a 30% drawdown does not liquidate you.', '2-3 tx, ' + gas.tx + ' each', '10 min');
      step('Re-supply or deploy the borrowed stablecoin inside the same protocol so both sides of the book count; check the health factor each week and repay before any rate spike.', 'borrow APR on the loan', '2 min/week for 30+ days');
    } else if (pb === 'trade') {
      step('Make a first swap or trade on ' + r.name + ' worth ~' + fmtUsd(ticket / 5) + ', then provide liquidity in its deepest pair with a range at least 2x the pair\'s weekly move.', 'swap fee ~0.05-0.3% + ' + gas.tx, '15 min');
      step('Repeat a small trade on 4+ separate weeks rather than one large burst; distinct active weeks and real fees paid are what retroactive drops have historically counted.', '~' + fmtUsd(ticket * 0.004) + '/week in fees', '5 min/week for 4-8 weeks');
    } else if (pb === 'rwa') {
      step('Complete the issuer\'s onboarding (KYC or whitelist) for ' + r.name + '; RWA products often gate minting, so start this first and check the minimum subscription size.', 'KYC is free; mint ' + gas.tx, '1-3 days to clear');
      step('Subscribe the minimum ticket, then hold or use the receipt token as collateral where the docs list integrations; holding period, not churn, is the likely metric.', 'issuer fee ~0.1-0.5%/yr', '30+ days hold');
    } else {
      step('Bridge to ' + chain + ' through ' + r.name + '\'s own route, then use 3+ of its native apps (swap, lend, stake) so the address shows breadth, not a single deposit.', gas.tx + ' per action', '30 min');
      step('Keep weekly on-chain activity for a month: one swap, one deposit and one governance or staking action a week from the same address.', '~$1-5/week', '10 min/week for 4+ weeks');
    }
    step('Model expectation: at ' + Math.round(C.community_share * 1000) / 10 + '% of an implied ' + fmtUsd(r.implied_value_usd) + ' launch split pro rata by TVL, a ' + fmtUsd(ticket) + ' position earns ~' + reward + '; exit if 7-day TVL falls below -20% or the team states no token.', 'opportunity cost of ' + fmtUsd(ticket), 'review at every epoch');
    step('Track ' + r.name + ' announcements (docs, governance forum, official X) for a points page or snapshot date; when a points page appears, link the wallet and claim any referral or season-one boost.', '$0', '5 min/week');
    return S;
  }

  /** The whole radar from one snapshot: ranked pre-token board, live comps, excluded derivatives. */
  function build(snap) {
    var multiples = categoryMultiples(snap.protocols);
    var watch = {}; snap.watchlist.forEach(function (s) { watch[s] = 1; });
    var rows = [], live = [], excluded = [];
    snap.protocols.forEach(function (p) {
      if (tokenRecorded(p)) { live.push(p); return; }
      var why = derivativeReason(p);
      if (why && !watch[p.slug]) { excluded.push({ slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, reason: why }); return; }
      var cat = multiples.byCategory[p.category || 'Uncategorised'];
      var m = cat && cat.n ? cat : multiples.global;
      var growth = p.change_7d == null ? 0 : clamp(p.change_7d, C.growth_floor, C.growth_cap);
      var age = p.listed_at ? Math.max(0, daysBetween(p.listed_at, snap.as_of)) : null;
      var ageUsed = age == null ? C.unknown_age_days : age;
      var momentum = Math.pow(1 + growth / 100, C.growth_power);
      var runway = C.runway_floor + (1 - C.runway_floor) * Math.min(ageUsed, C.runway_days) / C.runway_days;
      var reach = 1 + C.reach_weight * Math.log(Math.max(1, p.chains.length));
      var f = momentum * runway * reach;
      var implied = Math.max(1, Math.round(p.tvl_usd * m.mult * f));
      rows.push({
        slug: p.slug, name: p.name, category: p.category, chains: p.chains, tvl_usd: p.tvl_usd, change_7d: p.change_7d,
        listed_at: p.listed_at, age_days: age, watchlist: !!watch[p.slug], token_status: 'pre-token',
        implied_value_usd: implied,
        implied_low_usd: Math.max(1, Math.round(p.tvl_usd * m.lo * f)),
        implied_high_usd: Math.max(1, Math.round(p.tvl_usd * m.hi * f)),
        airdrop_per_1k: Math.round(1000 * C.community_share * implied / p.tvl_usd * 100) / 100,
        pressure: pressure(p.tvl_usd, growth, ageUsed),
        playbook: PLAYBOOKS[playbook(p.category)].label,
        factors: { multiple: m.mult, comps: cat ? cat.n : 0, pooled: !(cat && cat.n), momentum: momentum, runway: runway, reach: reach }
      });
    });
    rows.sort(function (a, b) { return b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : 1); });
    rows.forEach(function (r, i) { r.rank = i + 1; r.plan = farmPlan(r); });
    live.sort(function (a, b) { return (b.mcap_usd || 0) - (a.mcap_usd || 0); });
    return { as_of: snap.as_of, source: snap.source, floor_usd: snap.floor_usd, constants: C, rows: rows, live: live, excluded: excluded, multiples: multiples, watch_n: snap.watchlist.length, universe: snap.protocols.length };
  }

  root.RadarModel = { version: 'radar-2', constants: C, build: build, farmPlan: farmPlan, fmtUsd: fmtUsd, derivativeReason: derivativeReason };
})(typeof window !== 'undefined' ? window : globalThis);
