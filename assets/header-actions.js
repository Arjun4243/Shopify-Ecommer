import { Component } from '@theme/component';
import { StandardEvents, CartLinesUpdateEvent } from '@shopify/events';
import { DrawerOpenEvent, DrawerCloseEvent } from '@theme/theme-drawer';

/**
 * Header actions component that manages cart notifications, the cart drawer's
 * expanded state, and a cart shortcut when the header cart is not visible.
 *
 * @typedef {object} Refs
 * @property {HTMLElement} liveRegion - The live region for cart announcements.
 *
 * @extends {Component<Refs>}
 */
class HeaderActions extends Component {
  requiredRefs = ['liveRegion'];

  /** @type {ShadowRoot | null} */
  #accountRoot = null;
  /** @type {number | null} */
  #cartShortcutFrame = null;
  #accountObserver = new MutationObserver(() => this.#syncAccountCartShortcut());
  #headerObserver = new ResizeObserver(() => this.#scheduleAccountCartSync());
  #headerStateObserver = new MutationObserver(() => this.#scheduleAccountCartSync());

  connectedCallback() {
    super.connectedCallback();
    document.addEventListener(StandardEvents.cartLinesUpdate, this.#onCartUpdate);
    document.addEventListener(DrawerOpenEvent.eventName, this.#onDrawerStateChange);
    document.addEventListener(DrawerCloseEvent.eventName, this.#onDrawerStateChange);
    this.addEventListener('open', this.#onAccountInteraction, true);
    this.addEventListener('click', this.#onAccountInteraction, true);
    this.addEventListener('close', this.#onAccountClose, true);
    window.addEventListener('resize', this.#onHeaderResize);
    document.addEventListener('scroll', this.#scheduleAccountCartSync, { capture: true, passive: true });
    this.#syncCartTriggerAriaExpanded();
  }

  updatedCallback() {
    super.updatedCallback();
    this.#positionAccountDialog();
    if (this.#accountRoot) this.#watchAccountCartShortcut();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    document.removeEventListener(StandardEvents.cartLinesUpdate, this.#onCartUpdate);
    document.removeEventListener(DrawerOpenEvent.eventName, this.#onDrawerStateChange);
    document.removeEventListener(DrawerCloseEvent.eventName, this.#onDrawerStateChange);
    this.removeEventListener('open', this.#onAccountInteraction, true);
    this.removeEventListener('click', this.#onAccountInteraction, true);
    this.removeEventListener('close', this.#onAccountClose, true);
    window.removeEventListener('resize', this.#onHeaderResize);
    document.removeEventListener('scroll', this.#scheduleAccountCartSync, true);
    this.#stopAccountCartWatch();
  }

  /** @param {Event} event - An account trigger click or composed account open event. */
  #onAccountInteraction = (event) => {
    if (!(event.target instanceof Element) || !event.target.closest('shopify-account')) return;
    this.#positionAccountDialog();
    if (event.type === 'open') this.#watchAccountCartShortcut();
  };

  /** @param {Event} event - The native account sheet close event. */
  #onAccountClose = (event) => {
    if (event.target instanceof Element && event.target.matches('shopify-account')) this.#stopAccountCartWatch();
  };

  #onHeaderResize = () => {
    this.#positionAccountDialog();
    this.#scheduleAccountCartSync();
  };

  #watchAccountCartShortcut() {
    this.#stopAccountCartWatch();
    const account = this.querySelector('shopify-account');
    if (!account?.shadowRoot) return;

    this.#accountRoot = account.shadowRoot;
    // Shopify rebuilds this menu after sign-in and account navigation.
    this.#accountObserver.observe(this.#accountRoot, { childList: true, subtree: true });
    this.#headerObserver.observe(this);
    const columns = this.closest('.header__columns');
    if (columns) this.#headerObserver.observe(columns);
    const trigger = this.querySelector('[data-header-cart-trigger]');
    if (trigger) {
      this.#headerObserver.observe(trigger);
      const icon = trigger.querySelector('.svg-wrapper svg');
      if (icon) this.#headerObserver.observe(icon);
      for (let node = trigger; node; node = node.parentElement) {
        this.#headerStateObserver.observe(node, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
      }
    }
    this.#syncAccountCartShortcut();
  }

  #stopAccountCartWatch() {
    this.#accountObserver.disconnect();
    this.#headerObserver.disconnect();
    this.#headerStateObserver.disconnect();
    this.#accountRoot = null;
    if (this.#cartShortcutFrame !== null) cancelAnimationFrame(this.#cartShortcutFrame);
    this.#cartShortcutFrame = null;
  }

  #scheduleAccountCartSync = () => {
    if (!this.#accountRoot || this.#cartShortcutFrame !== null) return;
    this.#cartShortcutFrame = requestAnimationFrame(() => {
      this.#cartShortcutFrame = null;
      this.#syncAccountCartShortcut();
    });
  };

  #isHeaderCartVisible() {
    const trigger = this.querySelector('[data-header-cart-trigger]');
    if (!(trigger instanceof HTMLElement)) return false;

    const icon = trigger.querySelector('.svg-wrapper svg');
    const target = icon?.getClientRects().length ? icon : trigger;
    if (!target.getClientRects().length) return false;
    const bounds = target.getBoundingClientRect();
    const tolerance = 1;
    if (
      bounds.width <= 0 || bounds.height <= 0 || bounds.left < -tolerance || bounds.top < -tolerance ||
      bounds.right > document.documentElement.clientWidth + tolerance ||
      bounds.bottom > document.documentElement.clientHeight + tolerance
    ) return false;

    for (let node = target; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0) return false;
      const clip = node.getBoundingClientRect();
      if (/^(hidden|clip|scroll|auto)$/.test(style.overflowX)) {
        if (bounds.left < clip.left - tolerance || bounds.right > clip.right + tolerance) return false;
      }
      if (/^(hidden|clip|scroll|auto)$/.test(style.overflowY)) {
        if (bounds.top < clip.top - tolerance || bounds.bottom > clip.bottom + tolerance) return false;
      }
    }
    return true;
  }

  #syncAccountCartShortcut() {
    const root = this.#accountRoot;
    if (!root) return;
    const existing = root.querySelector('[data-account-cart-shortcut]');
    if (this.#isHeaderCartVisible()) {
      if (existing) {
        const row = existing.parentElement;
        if (root.activeElement === existing && existing.nextElementSibling instanceof HTMLElement) {
          existing.nextElementSibling.focus({ preventScroll: true });
        }
        existing.remove();
        row?.part.remove('theme-account-cart-row');
        for (const child of row?.children ?? []) child.part.remove('theme-account-shortcut');
      }
      return;
    }
    if (existing) return;

    // Enhance only Shopify's two-button quick-link row; leave custom menus and sign-in forms intact.
    const row = root.querySelector('.account__menu-region nav.stack-inline');
    if (!(row instanceof HTMLElement)) return;
    const links = Array.from(row.children);
    if (links.length !== 2 || !links.every((link) => link instanceof HTMLAnchorElement)) return;
    const [orders, profile] = /** @type {HTMLAnchorElement[]} */ (links);
    if (!orders || !profile) return;
    if (!/\/(orders)(\/|$)/.test(new URL(orders.href).pathname)) return;
    if (!/\/(profile|addresses)(\/|$)/.test(new URL(profile.href).pathname)) return;

    const template = this.querySelector('[data-account-cart-shortcut-template]');
    if (!(template instanceof HTMLTemplateElement)) return;
    const link = template.content.querySelector('a')?.cloneNode(true);
    if (!(link instanceof HTMLAnchorElement)) return;
    link.className = orders.className;
    row.insertBefore(link, profile);
    row.part.add('theme-account-cart-row');
    for (const child of row.children) child.part.add('theme-account-shortcut');
  }

  #positionAccountDialog = () => {
    const account = this.querySelector('shopify-account');
    if (!(account instanceof HTMLElement)) return;

    const bottom = Math.max(0, Math.ceil(account.getBoundingClientRect().bottom));
    account.style.setProperty('--account-offset-top', `${bottom}px`);
    account.style.setProperty('--account-trigger-bottom', `${bottom}px`);
  };

  #syncCartTriggerAriaExpanded = () => {
    const cartDrawer = document.getElementById('cart-drawer');
    if (!cartDrawer) return;
    const trigger = this.querySelector('[aria-controls="cart-drawer"]');
    if (!trigger) return;
    trigger.setAttribute('aria-expanded', cartDrawer.hasAttribute('open') ? 'true' : 'false');
  };

  /**
   * Syncs `aria-expanded` on the cart-drawer trigger when the drawer opens or closes.
   * @param {Event} event
   */
  #onDrawerStateChange = (event) => {
    const target = /** @type {HTMLElement | null} */ (event.target);
    if (target?.id !== 'cart-drawer') return;
    this.#syncCartTriggerAriaExpanded();
  };

  /**
   * Handles cart update events and announces the new count to screen readers.
   * @param {CartLinesUpdateEvent} event
   */
  #onCartUpdate = (event) => {
    event.promise
      ?.then(({ cart }) => {
        const cartCount = cart?.totalQuantity;
        if (cartCount === undefined) return;

        this.refs.liveRegion.textContent = `${Theme.translations.cart_count}: ${cartCount}`;
      })
      .catch((error) => {
        if (error?.name !== 'AbortError') console.warn('[header-actions] Event promise rejected:', error);
      });
  };
}

if (!customElements.get('header-actions')) {
  customElements.define('header-actions', HeaderActions);
}
