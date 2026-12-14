  const setupGemstoneTabs = (root = document) => {
    const tabsets = root.matches?.('[data-gemstone-tabs]') ? [root] : root.querySelectorAll('[data-gemstone-tabs]');
    tabsets.forEach((tabset) => {
      if (tabset.dataset.gemstoneTabsReady === 'true') return;
      tabset.dataset.gemstoneTabsReady = 'true';
      const tabs = Array.from(tabset.querySelectorAll('[data-gemstone-tab]'));
      const panels = Array.from(tabset.querySelectorAll('[data-gemstone-panel]'));

      const activateTab = (target) => {
        tabs.forEach((tab) => {
          tab.setAttribute('aria-selected', String(tab.dataset.gemstoneTab === target));
        });

        panels.forEach((panel) => {
          panel.hidden = panel.dataset.gemstonePanel !== target;
        });
      };

      tabs.forEach((tab) => {
        tab.addEventListener('click', () => activateTab(tab.dataset.gemstoneTab));
      });

      tabset.querySelectorAll('[data-gemstone-write-review]').forEach((button) => {
        if (button.dataset.reviewHandlerAttached === 'true') return;

        button.dataset.reviewHandlerAttached = 'true';
        button.addEventListener('click', () => {
          const reviews = button.closest('.gemstone-spec-panel__reviews');
          const judgeMeButton = reviews?.querySelector(
            "[data-testid='write-review-button'], .jm-action-buttons__button"
          );

          judgeMeButton?.click();
        });
      });
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setupGemstoneTabs(), { once: true });
  } else {
    setupGemstoneTabs();
  }
  document.addEventListener('shopify:section:load', (event) => setupGemstoneTabs(event.target));
