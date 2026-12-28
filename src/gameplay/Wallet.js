import { Storage } from '../utils/storage.js';
import { SKINS, GACHA, REWARDS, skinById } from './skins.js';

/**
 * Tokens and hand skins, saved in this browser (localStorage).
 * Tokens are earned by playing (Game / OnlineGame call earn), spent on the
 * Lucky Draw (Normal skins) or in the shop (Epic / Legend).
 */
export class Wallet {
  constructor() {
    this.data = Storage.load('wallet', { tokens: 0, owned: ['biasa'], equipped: 'biasa', misses: 0, winDay: '' });
    if (!this.data.owned.includes('biasa')) this.data.owned.push('biasa');
    if (!this.owns(this.data.equipped)) this.data.equipped = 'biasa';
    this._devTokens();
    this._giftTokens();
  }

  /**
   * Test builds for friends (npm run build:gift): the build carries
   * VITE_GIFT_TOKENS, and each player gets that many tokens once, the first
   * time they open it. Normal builds have no gift.
   */
  _giftTokens() {
    const gift = Math.floor(Number(import.meta.env?.VITE_GIFT_TOKENS) || 0);
    if (gift <= 0 || this.data.gifted) return;
    this.data.tokens = Math.max(this.data.tokens, gift);
    this.data.gifted = true;
    this.save();
  }

  /**
   * Developer shortcut, only on this laptop (localhost): open
   * http://localhost:8787/?tokens=9000 to set the token balance. Ignored on
   * the public link, so friends can't use it.
   */
  _devTokens() {
    if (typeof location === 'undefined') return;
    if (!['localhost', '127.0.0.1'].includes(location.hostname)) return;
    const url = new URL(location.href);
    const n = Number(url.searchParams.get('tokens'));
    if (!url.searchParams.has('tokens') || !Number.isFinite(n) || n < 0) return;
    this.data.tokens = Math.floor(n);
    this.save();
    url.searchParams.delete('tokens');
    history.replaceState(null, '', url); // so a refresh doesn't set it again
  }

  get tokens() { return this.data.tokens; }
  get equipped() { return this.data.equipped; }
  get equippedSkin() { return skinById(this.data.equipped); }
  /** Draws left before the guaranteed skin (for the Lucky Draw panel). */
  get pityLeft() { return GACHA.pity - this.data.misses; }

  owns(id) { return this.data.owned.includes(id); }

  save() { Storage.save('wallet', this.data); }

  earn(n) {
    n = Math.max(0, Math.round(n));
    this.data.tokens += n;
    this.save();
    return n;
  }

  /** +REWARDS.firstWinToday the first time a level is won each day, else 0. */
  firstWinBonus() {
    const today = new Date().toDateString();
    if (this.data.winDay === today) return 0;
    this.data.winDay = today;
    return this.earn(REWARDS.firstWinToday);
  }

  equip(id) {
    if (!this.owns(id)) return false;
    this.data.equipped = id;
    this.save();
    return true;
  }

  /** Shop: Epic / Legend skins. */
  buy(id) {
    const skin = skinById(id);
    if (!skin.price || this.owns(id) || this.data.tokens < skin.price) return false;
    this.data.tokens -= skin.price;
    this.data.owned.push(id);
    this.save();
    return true;
  }

  /**
   * Lucky Draw: GACHA.chance for a skin (rarity by GACHA.odds), otherwise a
   * few tokens back. A duplicate refunds GACHA.dupeRefund for its rarity. After GACHA.pity misses in a row
   * the next draw always gives a skin. Returns null if there aren't enough tokens, else
   * { kind: 'new' | 'dupe' | 'miss', skin?, refund }.
   */
  draw(random = Math.random) {
    if (this.data.tokens < GACHA.cost) return null;
    this.data.tokens -= GACHA.cost;
    const lucky = this.data.misses >= GACHA.pity || random() < GACHA.chance;
    let result;
    if (!lucky) {
      this.data.misses++;
      this.data.tokens += GACHA.consolation;
      result = { kind: 'miss', refund: GACHA.consolation };
    } else {
      this.data.misses = 0;
      // rarity first (Normal / Epic / Legend), then a skin of that rarity
      let roll = random();
      let rarity = 'normal';
      for (const [r, share] of Object.entries(GACHA.odds)) {
        if (roll < share) { rarity = r; break; }
        roll -= share;
      }
      const pool = SKINS.filter((s) => s.rarity === rarity);
      const skin = pool[Math.floor(random() * pool.length)];
      if (this.owns(skin.id)) {
        const refund = GACHA.dupeRefund[rarity];
        this.data.tokens += refund;
        result = { kind: 'dupe', skin, refund };
      } else {
        this.data.owned.push(skin.id);
        result = { kind: 'new', skin, refund: 0 };
      }
    }
    this.save();
    return result;
  }
}
