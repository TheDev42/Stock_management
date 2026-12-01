import { html, icon } from './util.js';

/* One item's tile. The stock page and the make page both use it, so they always look the same. */
export const photoUrl = (it) => `/api/items/${it.id}/photo?v=${it.photo}`;
export const picture = (it) => (it.photo === null
  ? html`<span class="tile-ph">${icon('camera')}</span>`
  : html`<img src="${photoUrl(it)}" alt="" draggable="false">`);

export const totalText = (it) => html`<span class="tile-total ${it.total === 0 ? 'none' : ''}"><strong>${it.total}</strong> in stock</span>`;

export const tile = (it, { thumb, tools = '', foot = '' }) => html`<article class="tile" data-id="${it.id}">
  <div class="tile-top">
    ${thumb}
    <div class="tile-text"><h2 class="tile-name">${it.name}</h2>${totalText(it)}</div>
    ${tools}
  </div>
  ${foot}
</article>`;
