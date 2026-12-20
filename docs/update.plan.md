# Update plan

Status: all issues are collected. Implementation starts only when the owner
says so.

## How to work

The owner starts each part, usually in a new session:

1. backend instructions, written from the "Backend" parts below;
2. backend implementation (code, tests, Swagger, docs);
3. frontend instructions. They may be written early; after the backend is done
   they are only corrected where it turned out differently;
4. frontend implementation in `../Gripr_frontend`.

Rules:

- Never commit or push.
- The present database is a test one.
- The seller details (U7), photos for the hero (U2), the code delivery service
  and a public backend address (U20) come later from the owner. Show blanks or
  fallbacks and do not wait for them.

When an issue is done, its final description moves into
the module docs and the issue is removed from this file.

## Priorities

- **P1**: wrong money, lost data, security, or a customer cannot order or pay.
- **P2**: a feature works incorrectly or blocks staff work.
- **P3**: an improvement or a new feature that blocks nothing.
- **P4**: texts, looks, and small cleanups.

Within one priority, issues that others depend on come first.

## Order of work

| Order | Issue | Priority | Backend | Frontend | Depends on | Status |
| ----- | ----- | -------- | ------- | -------- | ---------- | ------ |
| 1 | [U20. Sign-in codes are not sent](#u20-sign-in-codes-are-not-sent) | P1 | small | small | Supabase setup by the owner | done         |
| 2 | [U16. Gripr Lab types in the jewelry request form](#u16-gripr-lab-types-in-the-jewelry-request-form) | P2 | test only | small | - | done         |
| 3 | [U7. Complete texts of the "Покупцям" pages](#u7-complete-texts-of-the-покупцям-pages) | P2 | none | medium | seller details from the owner | done    |
| 4 | [U8. Calmer, more readable light theme](#u8-calmer-more-readable-light-theme) | P3 | none | medium | - | done    |
| 5 | [U10. Highlight the current section in the header](#u10-highlight-the-current-section-in-the-header) | P3 | none | small | - | done    |
| 6 | [U11. Compact catalog filters and a clearer toolbar](#u11-compact-catalog-filters-and-a-clearer-toolbar) | P3 | small | medium | - | done         |
| 7 | [U13. Ring size filter in the catalog](#u13-ring-size-filter-in-the-catalog) | P3 | small | small | U11 (same component) | done         |
| 8 | [U23. Stock of ready pieces by size](#u23-stock-of-ready-pieces-by-size) | P3 | medium | medium | U13 (size filter) | done         |
| 9 | [U21. Whole product photos and a full-screen viewer](#u21-whole-product-photos-and-a-full-screen-viewer) | P3 | small | medium | - | done         |
| 10 | [U2. Product carousel in the home hero](#u2-product-carousel-in-the-home-hero) | P3 | none | medium | - | done    |
| 11 | [U15. Custom request form, one step at a time](#u15-custom-request-form-one-step-at-a-time) | P3 | none | medium | U16 (same form) | done    |
| 12 | [U17. Example images and a cut for stones and details](#u17-example-images-and-a-cut-for-stones-and-details) | P3 | small | medium | U15 (same form) | done         |
| 13 | [U18. Preferred contact: phone, Telegram, or Viber](#u18-preferred-contact-phone-telegram-or-viber) | P3 | medium | medium | U15 (request form) | done         |
| 14 | [U19. Ordering without signing in](#u19-ordering-without-signing-in) | P3 | large | large | U18 (contact), U15 (request form), Supabase setup | done         |
| 15 | [U22. Visible "change this piece" button on the product page](#u22-visible-change-this-piece-button-on-the-product-page) | P4 | none | small | - | done    |
| 16 | [U3. Move the product type links below the collections](#u3-move-the-product-type-links-below-the-collections) | P4 | none | small | U2 (same page) | done    |
| 17 | [U9. Remove labels that repeat the page title](#u9-remove-labels-that-repeat-the-page-title) | P4 | none | small | - | done    |
| 18 | [U12. More specific name for the custom order link](#u12-more-specific-name-for-the-custom-order-link) | P4 | none | small | - | done    |
| 19 | [U14. Explain how a custom piece is made](#u14-explain-how-a-custom-piece-is-made) | P4 | small | medium | U12 (same page) | done         |
| 20 | [U4. Clearer texts of the three advantages](#u4-clearer-texts-of-the-three-advantages) | P4 | none | small | - | done    |
| 21 | [U5. Rename the "Вибір майстрів" section](#u5-rename-the-вибір-майстрів-section) | P4 | none | small | - | done    |
| 22 | [U6. Fuller footer brand block](#u6-fuller-footer-brand-block) | P4 | none | small | U7 (contacts) | done    |
| 23 | [U1. Center the header navigation](#u1-center-the-header-navigation) | P4 | none | small | U10 (same component) | done    |

## Issues

Each issue records: the problem, the expected result, what the code
does now and where, backend changes, frontend changes, how to check it, and
open questions.

### U1. Center the header navigation

**Problem.** On desktop the main links (Каталог, Колекції, На замовлення,
Gripr Lab) sit next to the logo, which leaves a large empty area before the
icons on the right.

**Decision.** Center them: logo on the left, links in the middle of the page,
language, theme, and icons on the right. It suits the small menu of a jewelry
brand and balances the header. The links must be centered on the page, not in
the space left between the logo and the icons.

**Now.** The frontend `site.header.module.scss` uses the grid
`auto 1fr auto` from 64rem, with the links at the start of the middle column.
Gripr and Gripr Lab share this header, so the change applies to both.

**Backend.** None.

**Frontend.**

1. `src/app/[lang]/components/site.header/site.header.module.scss`: from the
   desktop breakpoint use `grid-template-columns: 1fr auto 1fr` with a smaller
   gap (`--space-24`), and `white-space: nowrap` on the links. The side
   columns are equal while there is room; when there is not, the links move
   slightly off center instead of covering the logo or icons.
2. Gripr Lab has five longer links ("Надрукувати модель", "Замовити модель",
   "Прикраси Gripr") and a wider logo, about 1 130 px before gaps (estimate,
   measure it). They do not fit at 1 024 px, so the Lab header keeps the menu
   button until the wide breakpoint (80rem); `mobile.nav` must switch at the
   same width as the links.
3. The mobile and tablet header does not change.
4. Document the header layout in the frontend `docs/app.md`.
5. The highlight of the current link is a separate issue, U10.

**Check.** Both stores, both languages, both themes, at 1 024, 1 280, 1 440,
and 1 920 px: the middle of the links is the middle of the page (Lab at
1 280 px may be slightly off), nothing wraps or overlaps, and there is no
horizontal scroll. Below the switch width the menu button shows every link.

### U2. Product carousel in the home hero

**Problem.** The right half of the home hero shows only the large logo, which
repeats the logo in the header. The first screen of a store shows no jewelry,
and on phones that area is empty (the logo is hidden there).

**Decision.** Replace the logo with a carousel of up to five products, opened
by a short logo animation:

- **Opening:** the logo appears, then fades out while the first product fades
  in, about 1.2 s in total. It plays once per browser session. The heading,
  text, and buttons are visible at once and never wait for it.
- **Slide:** a large photo, name, "from" price, and the "Хіт" or "Новинка"
  badge; the whole slide links to the product.
- **Movement:** the next slide every 6 s; swipe, arrows, and dots. It stops on
  hover, on keyboard focus, after the customer uses a control, and in a hidden
  tab. A visible pause button is required for accessibility.
- **Reduced motion:** no opening and no automatic movement.

**Products.** Staff choose them with the existing flags: bestsellers
(`isHot`), then featured (`isFeatured`), then new (`isNew`), without
duplicates, and only products with a photo. They are not ranked by real
sales: with few orders that ranking is random, and it could put a weak photo
on the first screen. Ranking by sales can be added later.

**Now.** `home.hero.tsx` and `lab.hero.tsx` render `BrandMark size="hero"`.
`GET /storefront/home` already returns `hotProducts`, `featuredProducts`, and
`newProducts`, and both home pages already load it. There is no carousel in
the project.

**Backend.** None.

**Frontend.**

1. `src/modules/storefront`: a pure helper `heroProducts(home)` with the
   selection above.
2. `src/app/[lang]/(public)/components/hero.carousel`: a client component on
   native horizontal scrolling with scroll snap, without a new library. It
   receives the products as props. The logo opening is CSS.
3. `home.hero` and `lab.hero` stay Server Components and receive the products
   from their pages. Without any suitable product they show the logo as now;
   with one product there are no controls or movement.
4. Phones and tablets: the carousel is below the text and buttons, with the
   next slide partly visible as a hint to swipe.
5. Fixed image proportions, so the page does not jump. Only the first photo
   loads with priority.
6. Texts for the controls in `uk.ts` and `en.ts`; descriptions in the frontend
   `docs/app.md` and `docs/modules/storefront.md`.

**Check.** Both stores, languages, and themes, on phone, tablet, and desktop
widths; with 0, 1, and 5 products; by mouse, touch, and keyboard; with reduced
motion; a second visit in the same session has no opening; the page does not
shift while loading.

**Needed from the owner.** Good photos of three to five products, marked as
"Хіт" in the staff panel.

### U3. Move the product type links below the collections

**Problem.** On the Gripr home page the "Оберіть прикрасу" strip (Каблучки,
Підвіски, Дивитися всі) is directly under the hero, whose main button already
opens the catalog. Two ways to the same place follow each other.

**Decision.** Move the strip below the collections and above the first product
section. There it continues the choice: a collection, then a type of piece,
then products. New order: hero, promises, collections, types, popular, new,
featured.

**Now.** `(gripr)/page.tsx` renders `HomeCategories` between `HomeHero` and
`HomePromises`. `HomeShowcase` renders the collections and the product
sections together, so nothing can be placed between them from the page.

**Backend.** None.

**Frontend.**

1. Let `HomeShowcase` render the strip between the collections and the product
   sections (pass it in from the page), so it stays a Server Component.
2. Without collections the strip comes before the first product section. It
   still shows when there are no collections and no products in the sections,
   or when the home data fails to load but the types did.
3. With fewer than two types there is nothing to choose, so hide the strip.
4. `home.categories.module.scss`: between sections it needs a top border and
   the section spacing (`--space-64` above) instead of only a bottom border.
5. Gripr Lab: its home page has the same strip under the hero but no
   collections section. Move it below the "print / order a model" block,
   directly above the popular products, so both stores are consistent.
6. Update the home page description in the frontend `docs/app.md` ("placed
   directly under the hero") and `docs/modules/storefront.md`.

**Check.** Both stores on phone and desktop widths, with and without featured
collections, with one and several types; every link opens the catalog with the
right type.

### U4. Clearer texts of the three advantages

**Problem.** The strip under the Gripr hero uses unclear wording: "Ваша
конфігурація" sounds like software, and "Прозоре виготовлення" can be read as
"see-through". The small muted text is also hard to read.

**Decision.** Each title names a benefit and each text says what the customer
gets, in plain words, promising only what the store does.

| Now | New title | New text |
| --- | --- | --- |
| Ручна робота | Робота майстра | Ювелір обробляє й полірує кожну прикрасу вручну, а перед відправленням перевіряє її якість. |
| Ваша конфігурація | Прикраса під ваш вибір | Оберіть метал, камінь, розмір і гравіювання. Ціну та термін виготовлення побачите одразу. |
| Прозоре виготовлення | Замовлення під контролем | Стежте за етапами виготовлення та переглядайте фото процесу в особистому кабінеті. |

| Now | New title | New text |
| --- | --- | --- |
| Handmade | Crafted by a jeweler | Every piece is finished and polished by hand and checked for quality before it ships. |
| Your configuration | Made to your choice | Choose the metal, stone, size and engraving. See the price and production time right away. |
| Transparent crafting | Follow your order | Track each production stage and see photos of the work in your account. |

**Now.** `home.promises` in `uk.ts` and `en.ts`, shown by `home.promises.tsx`.
Only the Gripr home page uses them.

**Backend.** None.

**Frontend.**

1. Replace the six titles and texts in `src/shared/i18n/dictionaries`.
2. `home.promises.module.scss`: the text in `--color-text-secondary` and
   `--text-body` instead of the small muted style.
3. Remove the numerals I, II, III: they suggest steps in order, but these are
   three separate advantages. Use Phosphor icons in the same gold color, and
   an unordered list.

**Check.** Both languages and themes on phone, tablet, and desktop; the three
texts have a similar length and align.

**Confirmed by the owner.** Work by hand, a quality check, and photos of the
process are true for every order, so staff must add photos to the production
steps of each order.

### U5. Rename the "Вибір майстрів" section

**Problem.** The heading of the featured products on the Gripr home page
sounds unnatural in Ukrainian.

**Decision.**

| Language | Now | New |
| --- | --- | --- |
| uk | Вибір майстрів | Рекомендації майстрів |
| en | Makers’ choice | Recommended by our jewelers |

**Now.** `home.featured` in `uk.ts` and `en.ts`, used by `home.showcase.tsx`.
The section shows products with the `isFeatured` flag.

**Backend.** None.

**Frontend.** Change the two texts.

**Addition** (approved by the owner): show each product once on
the home page. A product marked bestseller, new, and featured now appears in
all three sections. The first section that has it keeps it (popular, new,
recommended), and a section left empty is hidden. The hero carousel (U2) does
not count, so its products also stay in the sections.

**Check.** The heading in both languages on phone and desktop.

### U6. Fuller footer brand block

**Problem.** Under the footer logo there are only two short lines, tight to
the logo. The block looks empty and says little about the store.

**Decision.** A short lead in the italic brand font, then two sentences in the
normal interface font, with more space between the parts.

| Part | Gripr, uk | Gripr, en |
| --- | --- | --- |
| Lead | Gripr — ювелірна майстерня, де прикраси створюють вручну. | Gripr is a jewelry atelier where every piece is made by hand. |
| Text | Працюємо із золотом, сріблом і камінням. Оберіть метал, камінь і розмір у каталозі або розкажіть про свою ідею, і ми створимо прикрасу на замовлення. | We work with gold, silver and gemstones. Choose the metal, stone and size in the catalog, or tell us your idea and we will make a bespoke piece. |
| Service | Етапи роботи видно в особистому кабінеті, а готову прикрасу доставимо Новою поштою. | Follow the work in your account, and receive the finished piece by Nova Poshta. |

| Part | Gripr Lab, uk | Gripr Lab, en |
| --- | --- | --- |
| Lead | Gripr Lab — студія смоляного 3D-друку майстерні Gripr. | Gripr Lab is the resin 3D printing studio of the Gripr atelier. |
| Text | Друкуємо мініатюри, фігурки, бюсти й декорації. Оберіть модель у каталозі, надішліть свій файл або замовте 3D-модель за вашим описом. | We print miniatures, figurines, busts and terrain. Choose a model in the catalog, send your own file, or order a 3D model from your description. |
| Service | Етапи роботи видно в особистому кабінеті, а готовий виріб доставимо Новою поштою. | Follow the work in your account, and receive the finished piece by Nova Poshta. |

**Now.** `site.footer.tsx` shows one `footer.about` text per store in a block
of at most 28rem, with 16 px between the logo and the text.

**Backend.** None.

**Frontend.**

1. `uk.ts` and `en.ts`: replace `footer.about` and `lab.footer.about` with
   `lead`, `text`, and `service`.
2. `site.footer.tsx`: three paragraphs. Only the lead keeps the italic brand
   font; longer text in it is hard to read.
3. `site.footer.module.scss`: 24 px between the logo and the lead, 12 px
   between paragraphs, 1.65 line height, at most 30rem wide, and 64 px between
   the footer columns from the desktop breakpoint.

**Waiting for the owner: contacts.** A "Контакти" column with the phone,
email, working hours, and social links would fill the footer usefully and
build trust. The real values are missing: the legal contacts page still has
placeholders. When they arrive, keep them in one place used by both the footer
and the legal page. Until then the column is not added.

**Check.** Both stores, languages, and themes on phone, tablet, and desktop;
the link columns stay aligned with the logo.

### U7. Complete texts of the "Покупцям" pages

**Problem.** The five pages are short drafts with unfilled seller details, and
some statements are wrong:

- Defects are accepted only within 14 days. Under article 8 of the consumer
  law claims are possible during the whole warranty period, and under article
  7 within two years when no period is set.
- Refunds take "7 banking days"; the law allows at most 7 days.
- A prepayment is called "завдаток" (earnest money), which has different legal
  consequences. The store takes prepayments. The payment button in an order
  (`payDeposit`) uses the same word and must say "Сплатити передоплату".
- The privacy policy does not name Supabase, Cloudinary, cookies, how long
  data is kept, or who the owner of the data is.
- "Умови для моделей клієнтів" does not say that it is about 3D printing and
  3D modeling. Next to jewelry, "моделі" can mean a piece or even a person.

**Decision.** Replace all texts with the full drafts in
the frontend
`src/modules/legal/legal.content.uk.ts` and add a sixth page, "Гарантія та догляд".

**Backend.** None.

**Frontend.**

1. `src/modules/legal`: the new texts in Ukrainian and English; a section may
   hold bullet and numbered lists besides paragraphs.
2. All blanks live once in `legal.seller.ts` and are used by every page and by
   the footer contacts (U6). An empty value is shown as a visible blank, for
   example "[Телефон]"; empty social links are left out.
3. `legal.article`: lists, the date of the edition, and a list of links to the
   other pages. Phone and email are links.
4. The new page `/legal/warranty`, with its title in both dictionaries, the
   footer, and the sitemap. The Gripr footer leaves out the 3D terms,
   which concern only Gripr Lab; the Lab footer keeps them.
5. Rename "Умови для моделей клієнтів" to "Умови 3D-друку та моделювання"
   ("3D printing and modeling terms") in both dictionaries (footer and page
   title) and in the offer and privacy texts. The page opens with a short
   introduction saying what it covers, so `legal.article` supports an
   introduction before the first section. The address `/legal/models` stays.
   The links in `lab.care`, `print.request.editor`, and `lab.request.form`
   must show the new title too.
6. Link the returns text on the Lab pages and the login form to the same
   pages, and check that the short Lab care texts do not contradict them.
7. Update the frontend `docs/modules/legal.md`, `docs/app.md`, and
   `docs/architecture.md`.

**Check.** Every page in both languages on phone and desktop; search for "["
lists only blanks the owner knows about; the sitemap has the new page;
the old title "Умови для моделей клієнтів" is not found anywhere.

**Needed from the owner.**

1. The blanks listed in the frontend `docs/modules/legal.md`.
2. Approval by a lawyer. Main questions:
   - whether a ready-made piece sold online may be refused for return. The
     list of resolution 172 and the regulator's articles say jewelry cannot be
     returned, but they rest on article 9 (exchange). Article 13, about
     distance sales, gives 14 days to withdraw and its exceptions name goods
     made to order, not jewelry. The draft therefore refuses returns of pieces
     made to order and accepts ready-made ones for 14 days;
   - the new list, resolution 1243 of 01.11.2024, has no jewelry. It replaces
     resolution 172 together with law 3153-IX;
   - the withholding for work already done when an order in production is
     cancelled;
   - the new consumer law 3153-IX, which is expected to apply after martial
     law ends and will need another edition of the texts.
3. Confirm what the texts promise: shipping in 1–2 working days, replies in 2
   working days, and free shipping both ways for confirmed defects.

**Not verified.** The text of the personal data law and of article 7 of the
e-commerce law could not be opened. The rights, the 30-day reply, and the
list of seller details follow general knowledge and search summaries.

### U8. Calmer, more readable light theme

**Problem.** The light theme is too bright and hard to read. The page is
almost white, all surfaces look alike, and small texts are pale. Measured
contrast (WCAG asks for 4.5 for small text and 3 for the outline of a
control):

| Pair | Now | New |
| ---- | --- | --- |
| Brightness of the page (relative luminance, white is 1) | 0.83 | 0.69 |
| Muted text on page / card / subtle surface | 4.31 / 4.62 / 3.90 | 6.16 / 6.76 / 5.43 |
| Secondary text on page | 7.50 | 8.26 |
| Gold text and links on page | 4.71 | 5.73 |
| Text on the gold button | 5.37 | 7.51 |
| Outline of inputs and buttons on page | 1.45 | 3.54 |

**Decision.** Keep the parchment and oxblood look, but make the page a deeper,
calmer parchment, let cards stand out as lighter sheets, and darken the small
texts, gold, and outlines. The dark theme does not change.

**Backend.** None.

**Frontend.**

1. `src/shared/styles/tokens.scss`, `[data-theme="light"]`:

   | Token | Now | New |
   | ----- | --- | --- |
   | `--color-background` | `#f2ead8` | `#e3d8c1` |
   | `--color-surface` | `#f8f2e5` | `#ebe2ce` |
   | `--color-surface-elevated` | `#fdf9f0` | `#f3ecdc` |
   | `--color-surface-subtle` | `#e9dfc9` | `#d8cbb0` |
   | `--color-text` | `#2b2217` | `#211910` |
   | `--color-heading` | `#6e2216` | `#5c1a10` |
   | `--color-text-secondary` | `#554734` | `#43362a` |
   | `--color-text-muted` | `#7b6b53` | `#574936` |
   | `--color-border` | `#d2c3a4` | `#b09d78` |
   | `--color-divider` | `#e1d5bb` | `#c4b492` |
   | `--color-primary` | `#86602a` | `#6b4919` |
   | `--color-primary-hover` | `#6e4e20` | `#553913` |
   | `--color-primary-active` | `#5a3f19` | `#422c0e` |
   | `--color-primary-contrast` | `#fdf9f0` | `#fbf6ea` |
   | `--color-garnet` | `#8a2b1d` | `#7a2116` |
   | `--color-success` / `-subtle` | `#2f6e43` / `#e1eedc` | `#205433` / `#d0dcc0` |
   | `--color-warning` / `-subtle` | `#8a5c00` / `#f6e8c4` | `#664200` / `#ead6a3` |
   | `--color-danger` / `-hover` / `-subtle` | `#a82a1c` / `#8a2014` / `#f6dfd6` | `#8f1f13` / `#74170d` / `#ecccbd` |
   | `--color-disabled` / `-text` | `#e6dcc7` / `#9c8f78` | `#d3c6aa` / `#857758` |
   | `--color-image-backdrop` | `#e8dfcb` | `#d8cbb0` |

   `--color-accent-glow`, `--color-garnet-subtle`, and `--color-focus-ring`
   follow the new gold and garnet. The focus ring must reach a contrast of 3.
2. The light Gripr Lab accent: `--color-primary` `#2c554b`, hover `#23453d`,
   active `#1b3630`, with the glow and focus ring to match.
3. A new token `--color-border-control` for the outline of inputs, selects,
   checkboxes, outlined buttons, and the type links: `#7f6d4b` in the light
   theme, the same as `--color-border` in the dark theme. Cards and tables
   keep the softer `--color-border`.
4. Texts that a customer must read, such as the three advantages (U4), use
   `--color-text-secondary`; muted is only for hints and dates.
5. Look for places that assumed an almost white page: product photos, the
   logo, collection cards, badges, and the 3D viewer.
6. Update the palette description in the frontend `docs/shared.md`.

**Check.** Home, catalog, product, cart, checkout, account, legal, Gripr Lab,
and the main staff pages in the light theme on phone and desktop, with before
and after screenshots; hover, focus, disabled, and error states; the dark
theme looks the same as before. The colors were chosen by measured contrast
and have not been seen on the site yet, so small changes are expected.

### U9. Remove labels that repeat the page title

**Problem.** Some pages show a small gold label above the title that says the
same thing, which looks like a mistake:

| Page | Label | Title |
| ---- | ----- | ----- |
| Gripr catalog | Каталог | Каталог прикрас |
| Gripr Lab catalog | Каталог | Каталог друку |
| Custom order (`/custom`) | На замовлення | Прикраса на замовлення |
| Print your model (`/lab/print`) | Надрукувати модель | Надрукувати модель |
| Order a model (`/lab/modeling`) | Замовити модель | Замовити модель |

The English pages repeat in the same way.

**Decision.** Remove the label on these pages: the title already says where
the customer is, and the collections page has no label either. A label stays
only where it adds something:

- a catalog opened for one product type, for example "Каталог" above
  "Каблучки". There the label becomes a link back to the whole catalog;
- the home pages ("Ювелірна майстерня", "Студія смоляного друку").

**Backend.** None.

**Frontend.**

1. `(public)/components/catalog.view/catalog.view.tsx`: pass `eyebrow` only
   when the title is a product type, as a link to the catalog. One component
   serves both stores.
2. The same file: the description lists every kind of jewelry, which does not
   fit under "Каблучки", so leave it out when the title is a product type.
3. `(gripr)/custom/page.tsx`, `lab/print/page.tsx`, and
   `lab/modeling/page.tsx`: remove the label, and its style in
   `custom/page.module.scss` and `lab.landing.module.scss`.
4. Write the rule in the frontend `docs/shared.md`: a label above a title
   never repeats the words of the title.

**Check.** The five pages and a catalog with one product type, in both
languages; the space above the titles is the same on all of them.

### U10. Highlight the current section in the header

**Problem.** Nothing in the header shows which section the customer is in. On
the catalog page "Каталог" looks like every other link.

**Decision.** The current link gets brighter text and the gold line that
links now show only on hover. The menu drawer on phones and the icons on the
right follow the same rule. Color is never the only sign.

| Open page | Highlighted |
| --------- | ----------- |
| `/catalog`, `/products/…` | Каталог |
| `/collections`, `/collections/…` | Колекції |
| `/custom` | Замовити за власним ескізом (U12) |
| `/lab/catalog`, `/lab/products/…` | Lab: Каталог |
| `/lab/collections`, `/lab/collections/…` | Lab: Колекції |
| `/lab/print`, `/lab/modeling` | Lab: the matching link |
| `/favorites`, `/cart` and `/checkout`, `/account/…` and `/login` | the matching icon |
| Home pages, legal pages | nothing; the drawer marks "Головна" on home |

The links to the other store ("Gripr Lab", "Прикраси Gripr") are never
highlighted, because that store has its own header.

**Backend.** None.

**Frontend.**

1. A helper that says whether a link is current for a path: it ignores the
   language and the query, matches whole path parts (`/lab` is not current on
   `/lab/print`), and counts product pages as the catalog.
2. `site.header` is a Server Component, so its links move to a small client
   component `header.nav` that uses `usePathname`, as `staff.nav` does.
3. Current link in `header.nav`: `--color-text`, the gold line always shown,
   and `aria-current="page"`, or `aria-current="true"` on a page inside the
   section such as a product.
4. `mobile.nav`: the current link is gold with a line on its left, with the
   same `aria-current`.
5. `header.account`: the current icon is gold and filled, with the same
   `aria-current`.
6. Document the rule in the frontend `docs/app.md`.

**Check.** Every row of the table in both stores, both languages, and both
themes, on phone and desktop; the highlight moves at once when going from one
page to another and with the browser's back button.

### U11. Compact catalog filters and a clearer toolbar

**Problem.**

- The filter column is bulky: every group is fully open, so it is longer than
  the screen even for two products.
- It offers choices that find nothing. The backend returns every active metal,
  stone, and style, such as platinum, even when no product has it.
- A stone that is a fixed part of a piece is not found by the stone filter,
  which looks only at the options a customer can choose.
- The number of products ("2 прикраси") is small and in the palest text color.
- The sort list shows only "Рекомендовані", with nothing to say that it sorts.
- The Gripr Lab catalog also counts "прикраси", although it sells prints.
- The chosen filters are seen only inside the filter column, so a customer who
  scrolled down cannot tell why few products are shown.
- The filter column has no title, shows a wide gray system scrollbar, and
  keeps the useful "Готові до відправки" and "Скинути фільтри" at the very
  bottom.
- On phones the filter drawer closes only with a small cross, and the filter
  button does not show how many filters are on.

**Decision.** Keep the filters on the left on desktop: there are up to eight
groups, too many for a row above the products. Collapse the groups, so that a
closed group is one line and opens on a click, and offer only choices that
find products. Make the toolbar readable and show the chosen filters above the
products.

Desktop:

```text
Фільтри Скинути фільтри | 2 прикраси          Сортування: [Рекомендовані v]
[ Назва або опис     ]  | [Срібло x] [Каблучки x]
[ ] Готові до відправки | ------------------------------------------------
[ ] Популярні           |  product   product   product   product
[ ] Новинки             |
[ Усі колекції       v] |
Тип виробу            - |
  (Каблучки) (Підвіски) |
Ціна                  + |
Метал: Срібло 925     + |
Камінь                + |
Стиль                 + |
```

Phone:

```text
2 прикраси
[ Фільтри (2) ]  [ Рекомендовані v ]
Скинути фільтри  [Срібло x] [Каблучки x]  ->  scrolls sideways
```

**Backend.**

1. `storefront.service.ts` `filters()`: return only metals, gemstones, tags,
   and collections that at least one published product of the store has, by
   the same rules as the product search (available option values only).
   `GET /storefront/reference` keeps all active values for the custom request
   form.
2. `gemstones` in the product search and in `filters()` also covers the fixed
   stones of a product.
3. The response shape does not change. Update Swagger, `docs/modules/storefront.md`,
   `docs/frontend.md`, and the e2e tests: an unused metal, stone, tag, and
   collection, a draft product, an unavailable option value, a fixed stone,
   and Gripr Lab.

**Frontend.**

1. `catalog.toolbar`: the count in `--text-lg` and `--color-text`, with the
   number in semibold. The sort label "Сортування" is visible from the tablet
   width and stays for screen readers on phones.
2. New results texts for Gripr Lab in both dictionaries: "1 модель",
   "2 моделі", "5 моделей" ("1 print", "2 prints").
3. A new component `catalog.active` under the toolbar: one chip for each
   chosen filter with a cross that removes it. It is hidden when nothing is
   chosen. On phones, where the filter column is not seen, the row starts with
   "Скинути фільтри". The chips are buttons with the label
   "Прибрати фільтр: Срібло". The price range is one chip.
4. `catalog.filters`: the title "Фільтри" at the top with "Скинути фільтри"
   beside it instead of at the bottom. The button shows only when something is
   chosen, and the title row stays in view while the column or the phone
   drawer scrolls. After the search come "Готові до відправки", "Популярні",
   "Новинки", a collection list in one line ("Усі колекції"), and then the
   groups type, price, metal, stone, and style:
   - the groups use the shared `Accordion`, several may be open at once. Type
     is open at first; a group with a chosen value opens when the page loads;
   - a closed group shows what is chosen, for example "Метал: Срібло 925" or
     "Метал: 2";
   - metals and stones are compact checkbox lines with the color dot instead
     of large pills; type and style stay pills;
   - a group shows up to six values, chosen ones always, and then "Показати
     ще 3". A group with no values is hidden;
   - the same panel is used in the phone drawer, with lines at least 44 px
     high there.
5. `catalog.view`: a thin scrollbar in the theme colors for the filter column,
   with its top lined up with the toolbar.
6. On phones the filter button shows the number of chosen filters, and the
   drawer ends with a fixed button "Показати результати (2)" that closes it
   (the text `showResults` exists and is not used). The
   filter button and the sort list share one row at equal width.
7. The search and price fields must follow when a chip removes their filter;
   today they keep their own state.
8. A helper that lists the chosen filters, used by the chips and the number on
   the button. Update the frontend `docs/app.md`.

**Check.** Both stores and languages at 360, 768, 1 024, and 1 440 px; with
no filters, one, and all of them; with every group closed the column fits a
screen 900 px high without a scrollbar; every offered value finds a product;
 removing each chip changes the results, the
address, and the filter column; no results; keyboard and screen reader use.

### U12. More specific name for the custom order link

**Problem.** "На замовлення" does not say what the customer can order. Catalog
pieces are also made to order, so it can be read as a list of those.

**Decision.** Name it after the customer's own idea: "Замовити за власним
ескізом" ("за ескізом" is the correct Ukrainian form of "по ескізу"). The page
must also say that a ready sketch is not required, because a description or
photos are enough; otherwise customers with only an idea may leave.

| Place | Text | Now | New |
| ----- | ---- | --- | --- |
| Header, phone menu, footer | `nav.custom` uk | На замовлення | Замовити за власним ескізом |
| | en | Bespoke | Order from your sketch |
| Home button | `home.heroCustom` uk | Створити на замовлення | Замовити за власним ескізом |
| | en | Order a bespoke piece | Order from your sketch |
| Page title | `custom.title` uk | Прикраса на замовлення | Прикраса за власним ескізом |
| | en | Bespoke jewelry | Jewelry from your sketch |
| Page text, added at the end of `custom.lead` | uk | - | Немає ескізу? Опишіть ідею словами або додайте фото — цього досить, щоб почати. |
| | en | - | No sketch? Describe the idea or add photos: that is enough to start. |

**Backend.** None.

**Frontend.**

1. Change the texts in `uk.ts` and `en.ts`. The address `/custom` stays.
2. The request names in the account and staff pages ("Індивідуальні запити")
   stay: there the customer already knows what they are.
3. The link becomes about twice as long: check it with the centered header
   (U1) at 1 024 px.

**Check.** Header, phone menu, footer, home button, and the page in both
languages; nothing wraps in the header at 1 024 px.

### U13. Ring size filter in the catalog

**Problem.** A customer who knows their ring size cannot see which rings are
made in it without opening each one.

**Decision.** Add the group "Розмір каблучки" to the catalog filters. Choosing
a size shows only rings that offer it. Lengths of chains, necklaces, and
bracelets are stored in the same field in centimeters, so the filter must
count only products of the ring type: 17 is a ring size for one product and
17 cm for another.

**Backend.**

1. `GET /storefront/products`: a new parameter `ringSizes` (numbers,
   comma-separated or repeated, any match, at most 20). It returns products
   of the type `ring` with an available value of a `size` group equal to one
   of the sizes. The column is `real`, so the parameter is compared as
   `real`; otherwise sizes such as 16.3 would not match.
2. `GET /storefront/filters`: a new field `ringSizes`, the sorted sizes that
   published rings of the store offer. It is empty for Gripr Lab.
3. Swagger, `docs/modules/storefront.md`, `docs/frontend.md`, and e2e tests:
   a whole and a fractional size, two sizes, a size that no ring has, an
   unavailable size, a bracelet with the same number, a size together with a
   metal, a wrong value (`400`), and Gripr Lab.

**Frontend.**

1. `storefront.types.ts` and `storefront.filters.ts`: `ringSizes` in the
   address (`ringSizes=17,17.5`), in the API query, and in
   `hasActiveFilters`. The current list parser rejects a dot, so sizes need
   their own.
2. `catalog.filters`: the group after the type, with small equal buttons in
   rows of four and the number in the format of the language ("17,5" in
   Ukrainian, "17.5" in English). All sizes are shown, without "Показати ще".
3. The group is hidden when another product type is chosen; choosing such a
   type also clears the sizes. It opens by itself when "Каблучки" is chosen.
4. The chip above the products says "Розмір 17,5" (U11).
5. Update the frontend `docs/app.md`.

**Check.** One and two sizes, with and without the type; a link with sizes
opened directly; switching from rings to pendants; phone drawer; both
languages; no sizes in Gripr Lab.

**Sizes.** The store makes rings from 15 to 23 in steps of 0.5. The size
presets of the product editor (`JEWELRY_SIZE_PRESETS` in the frontend
`product.sizing.ts`) now end at 20 and must go to 23.

**Limitation.** Until U23 is done, "Готові до відправки" together with a size
may show a ring whose ready piece has another size.

### U14. Explain how a custom piece is made

**Problem.** The four steps on `/custom` have no heading, so it is not clear
what they are. The texts are short and pale, use words a customer may not know
("референси"), call the prepayment "завдаток" (see U7), and leave out when to
pay, what the customer approves, and how the piece is delivered.

**Decision.** Add the heading "Як ми створюємо ваш виріб" with a short note,
and describe the whole way in six steps. The steps follow what the system
really does: request, proposal, 3D model approval, casting, stones and
finishing, delivery, with payment in parts.

Heading: **Як ми створюємо ваш виріб** / How we create your piece

Note: Від першої ідеї до готової прикраси — шість кроків. Ви погоджуєте ціну
та 3D-модель до початку виготовлення й бачите кожен етап в особистому
кабінеті. / Six steps from the first idea to the finished piece. You approve
the price and the 3D model before production starts, and follow every stage in
your account.

| Step | Ukrainian | English |
| ---- | --------- | ------- |
| 1 | **Ваша ідея.** Опишіть прикрасу, додайте ескіз або фото, вкажіть метал, розмір і бюджет. Запит безкоштовний і ні до чого вас не зобов’язує. | **Your idea.** Describe the piece, add a sketch or photos, and give the metal, size, and budget. The request is free and does not commit you to anything. |
| 2 | **Ціна й термін.** Майстер вивчає запит і безкоштовно готує пропозицію: зображення майбутньої прикраси, матеріали, ціну й термін. Ви можете попросити зміни. Оплата — лише після вашого погодження. | **Price and timing.** A jeweler studies your request and prepares a free proposal: an image of the future piece, the materials, price, and timing. You can ask for changes. You pay only after you approve it. |
| 3 | **3D-модель.** Створюємо модель і показуємо, який вигляд матиме прикраса. За потреби друкуємо пластикову копію для примірки. Далі працюємо після вашого погодження. | **3D model.** We make a model that shows how the piece will look and, if needed, print a plastic copy to try on. We continue after you approve it. |
| 4 | **Лиття.** За погодженою моделлю відливаємо прикрасу з обраного металу та готуємо її до оздоблення. | **Casting.** We cast the piece from the approved model in the metal you chose and prepare it for finishing. |
| 5 | **Камені та оздоблення.** Ювелір закріплює камені, полірує виріб, за бажанням наносить гравіювання або покриття. | **Stones and finishing.** A jeweler sets the stones, polishes the piece, and adds engraving or a coating if you wish. |
| 6 | **Перевірка й доставка.** Перевіряємо якість і після повної оплати надсилаємо прикрасу «Новою поштою». | **Check and delivery.** We check the quality and, after the full payment, send the piece by Nova Poshta. |

Line under the steps: Оплата частинами: 3D-модель, передоплата за
виготовлення, решта перед відправленням. Точні суми вказані в пропозиції. /
You pay in parts: the 3D model, a prepayment for production, and the rest
before shipping. The exact amounts are in the proposal.

**Image of the piece.** The owner makes it with AI instead of drawing a sketch,
so the site says "зображення", not "ескіз". The page description
(`custom.description`) becomes "Опишіть ідею — ми безкоштовно підготуємо
зображення прикраси та пропозицію з ціною й терміном". Under the image in a
proposal: "Зображення створене за допомогою ШІ й показує ідею. Точний вигляд
ви погодите на 3D-моделі." / "This image was made with AI and shows the idea.
You approve the exact look on the 3D model." If a piece needs no 3D model, the
second sentence is "Готовий виріб може дещо відрізнятися".

**Backend.** A proposal has no images now. Add `images` (up to 5, uploaded by
staff) to proposals of both stores, with a migration, checks, Swagger,
`docs/modules/custom.requests.md`, and e2e tests. Each version keeps its own
images.

**Frontend.**

1. `(gripr)/custom/page.tsx`: a section with the heading (`h2`) and note,
   steps as `h3`, the payment line, and the button "Створити запит" again at
   the end.
2. Six steps in three columns on desktop, two on tablets, and one on phones.
   Texts use `--color-text-secondary` and `--text-body` instead of the small
   pale style.
3. Replace `custom.steps` and add the new texts in `uk.ts` and `en.ts`.
4. The Gripr Lab pages `/lab/print` and `/lab/modeling` have the same steps
   without a heading: add "Як ми друкуємо вашу модель" and "Як ми створюємо
   вашу модель", and use the same text style.

5. Staff proposal editor: an image uploader, with "Додати із запиту" to reuse
   the customer's images. The customer sees the images at the top of the
   proposal, with the note above, and opens them in the viewer (U21).

**Check.** A proposal with and without images, a new version; the three pages in both languages and themes, on phone, tablet,
and desktop; the order of headings is correct.

**Decided by the owner.** The proposal is free. The images are made by staff
with AI outside the site and added to the proposal; a generator on the site
for customers is not part of this issue.

### U15. Custom request form, one step at a time

**Problem.** The request form (`/account/requests/new`) shows about ten
framed sections at once. It looks long and hard, although only the piece type
and the description are required. The images come near the end, although most
customers start from one, often made with AI. "Без каміння" is chosen from the start, so a customer who skips
the stones says "no stones" without meaning it.

**Decision.** Show one step at a time on the same page. "Далі" folds a step
into one line with its answer and the next step appears below it. A folded
step opens again on a click. The form starts with the image of the piece.

```text
Крок 3 з 7  =======-----------
v Зображення      [мініатюра] [мініатюра]           Змінити
v Виріб           Каблучка. Тонка, з листям...      Змінити
+-- Який метал обрати? ----------------------------------+
|  (o) Потрібна порада майстра    ( ) Обрати метал       |
|  [ Далі ]                                              |
+--------------------------------------------------------+
            Надіслати зараз, решту уточнить майстер
```

| Step | Fields | Required |
| ---- | ------ | -------- |
| 1. Зображення | up to 10 sketches, photos, or AI images | no |
| 2. Виріб | piece type, as tiles instead of a list; description | yes, description from 10 characters |
| 3. Метал | advice, or a metal | no |
| 4. Камені | advice, own stones, or none | no |
| 5. Розмір | ring size as buttons from 15 to 23 in steps of 0.5 with "Не знаю розмір" first, or a length in cm; left out for types without a size | no |
| 6. Гравіювання й покриття | engraving with its text, coating | no |
| 7. Бюджет і побажання | budget, date, comments, special requirements | no |

An open step has a question as its title; a folded one shows the short name
from the table above. "Що створюємо" without a question mark reads like an
unfinished phrase.

| Step | Ukrainian | English |
| ---- | --------- | ------- |
| 1 | Чи є у вас зображення прикраси? | Do you have an image of the piece? |
| 2 | Що створюємо? | What are we making? |
| 3 | Який метал обрати? | Which metal? |
| 4 | Чи потрібні камені? | Would you like stones? |
| 5 | Який розмір? | What size? |
| 6 | Додати гравіювання чи покриття? | Add engraving or a coating? |
| 7 | Який бюджет і термін? | What are your budget and timing? |
| 2, customizing a product | Що змінити у виробі? | What should we change? |
| Gripr Lab | Чи є у вас зображення? / Що моделюємо? / Що ви хочете отримати? / Чи є у вас готовий файл? / Є побажання? | Do you have an image? / What are we modeling? / What would you like to receive? / Do you have a file? / Any wishes? |

Texts of the first two steps:

- Under the first question: "Додайте ескіз, фото або зображення, створене ШІ.
  Так майстер швидше зрозуміє вашу ідею." / "Add a sketch, a photo, or an
  AI-made image. It helps the jeweler understand your idea faster."
- Instead of "Пропустити" in the first step: "Немає зображення — опишу
  словами" / "No image, I will describe it".
- The description is "Опишіть прикрасу". With an image its hint is "Що
  зберегти із зображення, а що змінити?", without one the present hint about
  the style and occasion. It stays required: a picture alone does not say
  what the customer wants made.
- A note under the images: "Реальний виріб може відрізнятися від зображення:
  майстер підкаже, що можливо в металі." / "The finished piece may differ
  from the image: the jeweler will advise what is possible in metal."

- Every step moves on with "Далі" (or "Пропустити" while an optional step is
  empty), not by itself after a choice: a choice made by mistake would jump
  away, and keyboard users could not move between the options.
- After step 2, "Надіслати зараз, решту уточнить майстер" sends the request
  at once, because the rest is optional.
- Metal and stones start at the advice option, so a skipped step asks for
  advice. It comes first in the list.

New texts of the choices. The present ones mix "I will choose" with "advise
me" and sound like speech:

| Choice | Now | Ukrainian | English |
| ------ | --- | --------- | ------- |
| Metal: advice | Не знаю — порадьте | Потрібна порада майстра | I need the jeweler’s advice |
| Metal: own | Оберу метал | Обрати метал | Choose a metal |
| Stones: advice | Порадьте камені | Потрібна порада майстра | I need the jeweler’s advice |
| Stones: own | Вкажу камені | Обрати камені | Choose stones |
| Stones: none | Без каміння | Без каменів | No stones |
| Lab resin: advice | Порадьте смолу | Потрібна порада майстра | I need the maker’s advice |

Gems are "камені" in all customer texts; "каміння" reads as rocks. The staff
proposal editor uses the same choice texts, so check how they read there.

Stone size. It may already be left empty, but nothing says so, and most
customers do not know sizes in millimeters. The text field becomes a list:

- "Не знаю — на розсуд майстра" ("Not sure, the jeweler decides"), chosen at
  first and sent as no size;
- 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, and 10 mm;
- "Інший розмір", which opens a field for a number.

The label is "Розмір каменя (необов’язково)", with the hint "Діаметр або
довша сторона". The quantity has the hint "Приблизно: майстер уточнить". The
staff proposal editor keeps the plain number field. A stone without a size
says "розмір на розсуд майстра" in the customer's request and for staff.
`specification.view` writes "mm" in the Ukrainian text too; it must be "мм".

**Backend.** None. The request keeps its format.

**Frontend.**

1. A shared component `form.steps` in `src/shared/ui`: the folded, open, and
   not yet shown states, the progress line, and "Змінити". It knows nothing
   about jewelry.
2. Split `specification.editor` into sections (metal, stones, size,
   engraving, coating, wishes). The staff proposal editor uses the same
   component and keeps all sections open, as now.
3. `request.form`: the seven steps. The number of steps follows the piece
   type. Changing the type clears a size of another kind and shows that step
   again as not answered.
4. Checks run on "Далі" for the open step. Sending checks everything and opens
   the first step with a mistake. An answer is never lost when a step folds.
5. Customizing a catalog product: the images come first too, step 2 has no
   type and asks "Що змінити у виробі?", and the values of the product are
   filled in and folded.
6. The Gripr Lab form works the same way: images, what we model with its
   description, the result and print options, the customer's own file, wishes. The link to
   the 3D terms stays next to the send button. A step cannot be left while a
   file is uploading.
7. Texts: the word "Референси" is replaced by "Зображення" everywhere a
   customer sees it; the step questions and short names, "Далі",
   "Пропустити", "Змінити", "Крок {n} з {total}" in both dictionaries.
8. Focus moves to the title of the new step, which scrolls into view; screen
   readers hear the step number; no movement with reduced motion.
9. `image.uploader` gets a wide mode for the first step: a large area that
   takes files dropped on it or pasted from the clipboard, besides choosing
   them. Other places keep the small tile.
   Everywhere, a file over 10 MB or of a wrong kind says so; now it only says
   "Не вдалося завантажити файл".
10. Update the frontend `docs/app.md`.

**Check.** Every piece type from start to finish, sending early after step 2,
a stone with no size, a listed size, and another size,
with and without an image, dropping and pasting an image, a photo from an
iPhone (HEIC, must also be visible to staff),
changing an earlier step, a mistake in a folded step, customizing a product,
the Gripr Lab form with its own file, the staff proposal editor (unchanged),
phone and keyboard only, both languages.

### U16. Gripr Lab types in the jewelry request form

**Problem.** The jewelry request form lists all types of both stores, so a
customer can choose "Мініатюра" or "Бюст". The backend accepts only jewelry
types there and answers `400`, so the customer fills in the whole form and
cannot send it.

**Decision.** Show only the nine jewelry types: Каблучка, Сережки, Підвіска,
Кольє, Ланцюжок, Браслет, Брошка, Запонки, Інше. The Gripr Lab form already
lists only its own types.

**Backend.** No code change: `custom.requests.service.ts` already rejects a
type of the other store. Add an e2e test for a Lab type in a Gripr request if
there is none.

**Frontend.**

1. `request.form.client.tsx`: use `JEWELRY_PRODUCT_TYPES` instead of
   `PRODUCT_TYPES`, and take `JewelryProductType` in `setProductType`, so the
   compiler catches this mistake next time.
2. `storefront.filters.ts`: the catalog address also accepts types of the
   other store (`/catalog?type=miniature` shows an empty jewelry catalog
   called "Мініатюри"). Pass the store and ignore types it does not have.
3. U15 turns this list into tiles and must use the same nine types.

**Check.** The list has nine types in both languages; a request of each type
is sent; `/catalog?type=miniature` and `/lab/catalog?type=ring` show the full
catalog; the Gripr Lab form is unchanged.

### U17. Example images and a cut for stones and details

**Problem.** The request form takes images in one place only, and staff see
them as one pile. A customer cannot say "this is the stone I want, and this
is the engraving". The cut of a stone can only be typed as a note.

**Decision.** The first step of the form (U15) keeps the images of the whole
piece. The later steps get their own small, optional "Додати приклад" tile,
so an image is attached to the thing it shows. The cut becomes a choice.

| Step | Extra images | Topic | Most |
| ---- | ------------ | ----- | ---- |
| 1. Зображення | the piece | `piece` | 10 |
| 4. Камені | stone, color, cut, setting | `stone` | 4 |
| 6. Гравіювання й покриття | engraving drawing, text style, surface, coating | `finish` | 3 |
| 7. Бюджет і побажання | anything else, such as a ring it will be worn with | `other` | 3 |

Each extra image may have a short caption ("Що на зображенні?"). The stone
images also show when the customer asks for advice on stones, but not with
"Без каменів".

**Backend.**

1. `referenceImages` of a custom request: an optional `topic` (`piece`,
   `stone`, `finish`, `other`; `piece` when it is missing) and at most 20
   images instead of 10. It is stored in the existing JSON column, so there is
   no migration; older requests answer `piece`. The shared `ImageAssetDto` of
   products and production photos does not change.
2. The cover of a request and the image of its order item take the first
   `piece` image, then any other.
3. `specification.stones[].cut`: optional, one of the calculator's
   `STONE_CUTS`, `null` when not given or in older records. It is allowed in
   requests, proposals, and order items.
4. Gripr Lab requests accept the same topics; its form uses only `piece`.
5. Swagger, `docs/modules/custom.requests.md`, `docs/frontend.md`, and e2e
   tests: topics, no topic, a wrong topic, 20 and 21 images, an image of
   another customer, a cut, no cut, a wrong cut, and the cover.

**Frontend.**

1. The small uploader with captions in steps 4, 6, and 7 of the jewelry form.
2. "Огранювання (необов’язково)" for each stone: "На розсуд майстра" at
   first, then Коло, Овал, Кушон, Принцеса, Смарагдове, Багет, Груша, Маркіз,
   Трильянт, Кабошон, Фантазійне, with a small outline of each shape. The
   note field then asks only for the color and wishes.
3. The customer's request and the staff request show the images in groups with
   titles ("Прикраса", "Камені", "Гравіювання й покриття", "Інше") and
   captions; the cut is shown with the stone.
4. The staff proposal editor gets the cut too and is filled in from the
   request.
5. The staff calculator calls the trillion cut "Трильйон", which is the
   number; the cut is "Трильянт".
6. Update the frontend `docs/app.md`.

**Check.** A request with images in every step and one with none; captions;
an older request; switching to "Без каменів" after adding stone images (they
are not sent); the cover in the lists; the proposal filled in from a request;
both languages, phone and desktop.

### U18. Preferred contact: phone, Telegram, or Viber

**Problem.** Staff can reach a customer only by the phone number. Customers
sign in with a phone, so a number is always known, but nothing says whether
they use Telegram or Viber or how they want to be contacted. The number is a
link only on the order page. A custom request shows the number only when the
customer has no name, and a print request shows neither.

**Decision.** Ask "Як з вами зв’язатися?" when a customer orders or sends a
request: phone call, Telegram, or Viber. Staff get a button that opens the
call or chat directly.

| Choice | Field | Button for staff |
| ------ | ----- | ---------------- |
| Телефон (first choice) | number, the account number is filled in | `tel:+380…` |
| Telegram | number or @username | `https://t.me/username` or `https://t.me/+380…` |
| Viber | number | `viber://chat?number=%2B380…` |

The last choice is remembered in the profile and filled in next time.

**Backend.**

1. A new enum `contact_method` (`phone`, `telegram`, `viber`) and the
   columns `contact_method` and `contact_value` on `orders`,
   `custom_requests`, `print_requests`, and `customers` (the remembered
   choice), with a migration. Both are nullable; an older record without them
   is shown as a phone call. The value is a copy, so a later profile change
   does not rewrite an order.
2. Checkout, accepting a proposal, creating a custom request, sending a print
   request, and `PATCH /customers/me` accept `contactMethod` and
   `contactValue`. Checks: a Ukrainian number, or for Telegram also a
   username (5 to 32 letters, digits, and "_", without "@", a pasted
   `t.me/…` link is cleaned). Without a value the account phone is used.
   The order keeps `contactPhone`, which Nova Poshta needs.
3. An order made from a custom request takes its contact from the request
   unless the customer changes it.
4. Admin responses of orders, custom requests, and print requests return both
   fields, and print requests also the customer's name and phone (now only
   `customerId`); customer responses return the customer's own. The order search also
   looks in `contactValue`.
5. Swagger, `docs/modules/orders.md`, `custom.requests.md`, `prints.md`,
   `customers.md`, `docs/frontend.md`, unit tests of the checks, and e2e
   tests of every route, including old records.

**Frontend.**

1. A shared component `contact.method`: three choices and one field. It is
   used in `order.contact.form`, next to the send button of the jewelry,
   Lab, and print request forms (so it is also seen when sending early, U15),
   and in the profile.
2. Hints: for Telegram "Номер або @username. Якщо ваш номер прихований,
   вкажіть username"; for Viber "Номер, до якого прив’язаний Viber".
3. A shared staff component `customer.contact`: the name, the number, the
   preferred method as the main button, the other methods as small icons, and
   a copy button. It is used on the order, custom request, print request, and
   customer pages; the lists show an icon of the method.
4. Texts in both dictionaries; update the frontend `docs/app.md`.

**Check.** Every form with every method; an empty and a wrong value; a pasted
Telegram link; older orders and requests; the buttons on a phone and a
computer; another customer never sees the contact.

**Limitations.** A Telegram link by number opens only when the customer lets
others find them by number, so a username is safer. The Viber button needs
Viber installed on the staff device; the copy button covers the rest. A chat
outside the site is not saved in the order, so agreements on price or changes
should be repeated in the site messages.

### U19. Ordering without signing in

**Problem.** The cart, checkout, and every request form send a visitor to the
sign-in page with a phone code. A customer who does not want an account, or
does not get the code, leaves without ordering.

**Decision.** A visitor can order and send requests as a guest. The phone
number is required and typed in the form, without a code; Telegram and Viber
are optional, with the same choice as in U18. Signing in stays as an option.

| | Guest | Signed in |
| --- | --- | --- |
| Cart, checkout, payment | yes | yes |
| Custom, Lab, and print requests, uploads, messages | yes, in the same browser | yes |
| Order and request pages | in the same browser | on every device |
| Favorites, profile, order history | sign in | yes |

**How it works.** The first time a visitor adds to the cart or starts a form,
the Next.js server creates an anonymous Supabase user
([docs](https://supabase.com/docs/guides/auth/auth-anonymous)). It has a real
user id, so the cart, orders, payments, uploads, and messages keep their
present ownership checks. Visitors who only browse get no session.

**Backend.**

1. `customers.is_guest`, with a migration. `ensure()` sets it from the
   `is_anonymous` claim, which `supabase.service.ts` already reads.
2. Checkout, proposals, and all requests answer `400` for a guest without a
   valid Ukrainian `contactPhone` (requests get the field from U18).
   Favorites and `PATCH /customers/me` answer `403` for guests. Review every
   other signed-in route and the storage policies, because a guest passes
   `AuthGuard`.
3. `POST /customers/me/merge-guest`: after signing in, moves the cart,
   orders, requests, files, and conversations of the guest to the account in
   one transaction. It takes the guest's own access token, checks that it is
   valid and anonymous, and never accepts a user id. Equal cart lines are
   added together.
4. `POST /customers/me/claim-order`: a signed-in customer adds a guest order
   made on another device with its number; the verified phone must equal the
   contact phone. Orders are not attached by phone alone, because a guest may
   mistype the number and a stranger would see the name and address. Limited
   attempts.
5. Admin lists and pages return `isGuest`.
6. Unpaid orders are never cancelled automatically: see "Unpaid orders" below.
7. A nightly job removes guests older than 30 days that have no orders or
   requests, with their carts and files. Supabase does not do it.
8. Swagger, module docs, `docs/frontend.md`, and e2e tests of every row of
   the table, another guest's data, merging, claiming, and the cleanup.

**Frontend.**

1. `account.auth.ts`: create the guest session from the server, when needed,
   once for parallel requests. Pages with it are never cached or prerendered.
2. `account.access.ts`: the cart, checkout, request forms, and the pages of
   single orders and requests allow guests; `/favorites`, `/account`, and the
   lists ask to sign in. The session gets `isGuest`, and `useIsSignedIn` is
   false for guests, so the header still shows "Увійти".
3. Checkout and request forms for a guest: "Номер телефону" is required and
   comes first, then the U18 choice. A line above offers "Вже маєте акаунт?
   Увійти", which returns to the same step with everything filled in.
4. After the order: the order number and "Збережіть номер замовлення. Щоб
   бачити його на інших пристроях, увійдіть за цим номером телефону". Signing
   in merges the guest's data.
5. Remove "Увійдіть, щоб…" from the product, set, custom, and Lab pages.
   Favorites keep it.
6. Staff pages show "Гість, номер не підтверджено" beside the contact (U18).
7. Update the frontend docs (`account.md`, `app.md`).
8. Change the texts of U7 that say a customer signs in to order (offer, section
   3) and that `account-session` is only for the account (privacy, section 6).
   Guests accept the offer with the order button, under a link to it.

**Unpaid orders.** By the owner's decision orders are never cancelled
automatically: custom pieces take long and are paid in parts. Checkout still
reserves ready pieces that nobody may ever pay for, so the staff order list
gets a filter "Не оплачено, тримає готовий виріб" with the age of the order,
and staff cancel such an order by hand, which returns the piece to stock.

**Setup by the owner, in Supabase.**

1. Allow anonymous sign-ins.
2. Turn on IP forwarding and give the Next.js server a secret key. The limit
   is 30 anonymous sign-ins an hour for one IP address by default, and our
   server creates them, so without forwarding all visitors share one limit
   ([docs](https://supabase.com/docs/guides/auth/rate-limits/ip-forwarding)).
3. Create a Cloudflare Turnstile key against bots. It is also checked when a
   phone code is requested, because Supabase applies it to all sign-ins.

**Check.** A full order and each request as a guest, paid on the LiqPay test
shop; signing in before, during, and after it, with a new and with an
existing account; another browser cannot open the order; cleared cookies; a
wrong phone; many sessions from one address; a signed-in customer sees no
change.

**Risks.** The phone of a guest is not verified, so staff should confirm made
to order pieces by phone or wait for the payment. Clearing the browser or
changing the device loses access to the page until the customer claims the
order by its number.

**Not verified.** Whether guests count toward the paid monthly user limit of
Supabase; check the plan before launch. The Turnstile rule in step 3 of the
setup must be confirmed in the Supabase captcha documentation.

### U20. Sign-in codes are not sent

**Problem.** "Отримати код" answers "Error sending confirmation OTP to
provider: auth account AC000… does not exist … twilio.com/docs/errors/20003".
Nobody can receive a code, so nobody can sign in, order, or open the staff
panel without an existing session.

**Cause.** The Supabase project sends the code through its built-in Twilio
provider, which holds a placeholder account. The project is designed to send
it through our backend instead (`POST /api/auth/sms-hook`: Telegram, then
Viber or SMS through TurboSMS). When the **Send SMS hook** is on, Supabase does
not call Twilio, so this error means that the hook is off or missing in the
Supabase project that the site uses. The code for it exists and has tests.

A second problem: the sign-in form shows any message from Supabase as it is,
in English and with the provider's account number and link.

**Setup by the owner.**

1. For work on a local computer now: Supabase, Authentication, Sign In /
   Providers, Phone, **Test phone numbers and OTPs**: add a number with a
   fixed six-digit code, for example `380501112233=123456`, and a "valid
   until" date. No message is sent for such numbers. If a test number worked
   before, its date has probably passed. Remove test numbers before launch:
   anyone who knows the code can sign in with them.
2. For real customers:
   - put the backend on a public HTTPS address; Supabase cannot call
     `localhost`;
   - Authentication, Hooks, **Send SMS hook**, type HTTPS, address
     `https://<api>/api/auth/sms-hook`, and turn it on;
   - copy its secret (`v1,whsec_…`) into `SUPABASE_SMS_HOOK_SECRET` of the
     backend and restart it;
   - fill in at least one of `TELEGRAM_GATEWAY_TOKEN` and `TURBOSMS_TOKEN`
     with `TURBOSMS_SENDER`, and have money on that account. Both are better:
     not everyone has Telegram.
   - set the code lifetime in Supabase to 300 seconds.

**Backend.**

1. At start, log a clear warning when neither Telegram nor TurboSMS is set up;
   now the first sign of it is a customer without a code.
2. Log the reason when no channel delivers a code (without the code and with
   the phone masked); now `sms.hook.service.ts` drops the error.
3. Update `docs/modules/auth.md` and the README with the test numbers and this
   error, and add tests.

**Frontend.**

1. `account.auth.ts` and `account.handlers.ts`: answer with our own codes
   (`phone_not_supported`, `rate_limited`, `delivery_failed`) and log the
   original message on the server. Never send a provider's text to the
   browser.
2. `phone.sign-in`: texts for them in both dictionaries. For a failed
   delivery: "Не вдалося надіслати код. Спробуйте ще раз за кілька хвилин або
   напишіть нам.", with the contact from U7.
3. Update the frontend `docs/modules/account.md`.

**Check.** A test number on a local computer; a real number through Telegram
and, for a number without Telegram, through Viber or SMS; the staff entry; a
switched-off hook shows our text, not the provider's; too many attempts.

### U21. Whole product photos and a full-screen viewer

**Problem.** The product page puts every photo into a 4:5 frame and cuts off
what does not fit, so wide, square, and tall photos lose their edges. A photo
cannot be opened, although customers want to look closely at stones and
details.

**Decision.**

- *Product page:* every photo is shown whole. The frame takes the shape of the
  product's first photo, between 3:4 (tall) and 4:3 (wide), and is never
  higher than the screen. A photo of another shape is fitted into the same
  frame over a blurred copy of itself, so there are no empty bars and the page
  does not jump when the photo changes.
- *Click on the photo:* a full-screen viewer with the photo at its full size.
- *Catalog cards:* keep one 4:5 shape, so that the grid stays even, but the
  crop is centered on the piece instead of the middle of the photo.

Viewer:

```text
 2 / 5                                             [x]

  <            whole photo, click to zoom            >

              [photo] [photo] [photo]
```

Arrows, swipe, and keyboard arrows change the photo; a click or double tap
zooms in up to the original size, dragging moves it, and pinching works on
phones; Esc, the cross, or a click beside the photo closes it. It opens at the
photo that was shown, and closing returns there.

**Backend.**

1. Nullable `width` and `height` on `product_images`, with a migration.
   Cloudinary returns both after an upload; now they are dropped.
2. Optional `width` and `height` (whole numbers, 1 to 20 000) in the image
   input, returned in product, storefront, and preview images.
3. Photos uploaded before have no sizes and work as 4:5. A one-time script
   reads the sizes from Cloudinary and fills them in.
4. Swagger, `docs/modules/catalog.md`, `docs/modules/media.md`,
   `docs/frontend.md`, and tests.

**Frontend.**

1. `media.upload.ts`: keep `width` and `height` from the Cloudinary answer and
   send them with the product.
2. `product.gallery`: the frame from the first photo, `object-fit: contain`,
   the blurred copy as a tiny image, and the photo as a button "Відкрити фото"
   with a magnifier icon in the corner. Thumbnails stay square and go into one
   row that scrolls when there are many.
3. On phones the photos can be swiped on the page too.
4. A shared component `image.viewer` in `src/shared/ui` on the Base UI dialog
   (it keeps the focus inside and stops the page from scrolling). It loads
   large images only when opened, and the next one in advance.
5. Use the same viewer for production photos, request images, and images in
   messages, for customers and staff.
6. `cloudinary.loader.ts`: an option for the automatic focus of the crop, used
   by the cards; check the result on real photos, and keep the present crop
   where it is worse.
7. Photos that belong to a metal or stone still change with the choice.
8. Texts in both dictionaries; update the frontend `docs/app.md` and
   `docs/shared.md`.

**Check.** Products with tall, square, wide, and very wide photos, mixed in
one product; one photo, many, and none; photos without sizes; small photos are
not enlarged beyond their size; phone (swipe, pinch), keyboard, and screen
reader; both themes; no jump while loading.

### U22. Visible "change this piece" button on the product page

**Problem.** "Змінити під себе" is a text link in a dark block with small pale
italic text. It looks like a note, not like something to press, although it
leads to a custom order of the piece.

**Decision.** A real button with a clear question above it. "Додати в кошик"
stays the only filled gold button, because it is the main action; the new
button is as large, with a gold outline.

```text
[            Додати в кошик            ] (♡)
----------------------------------------------
Не знайшли потрібний варіант?
Змінимо камінь, розмір, метал або дизайн. Майстер
надішле ціну й термін — це безкоштовно.
[  ✎  Змінити цей виріб                      ]
```

| Text | Ukrainian | English |
| ---- | --------- | ------- |
| Question | Не знайшли потрібний варіант? | Not quite what you need? |
| Explanation | Змінимо камінь, розмір, метал або дизайн. Майстер надішле ціну й термін — це безкоштовно. | We can change the stone, size, metal, or design. The jeweler will send a price and timing, free of charge. |
| Button | Змінити цей виріб | Change this piece |

**Backend.** None.

**Frontend.**

1. `product.experience`: the block with a subtle gold tint
   (`--color-accent-glow`) and a thin border on all sides instead of the line
   on the left; the question in `--text-lg`; the explanation in the normal
   font, `--text-body` and `--color-text-secondary`, not italic.
2. `ButtonLink`, large, full width, with a pencil icon. The outline variant of
   `Button` is gray, so add an `accent` variant: gold border and text, filled
   with gold on hover. It is for a second important action only.
3. The link stays the same: it passes the chosen options to the request form,
   which keeps them (U15).
4. Gripr Lab products have no such block; that stays.
5. Update the frontend `docs/shared.md` (button variants).

**Check.** Both themes (with U8) and languages, phone and desktop; the button
is not mistaken for "Додати в кошик"; the chosen metal and size arrive in the
request form; keyboard focus is visible.

### U23. Stock of ready pieces by size

**Problem.** The owner keeps the same ring ready in several sizes, but the
system has one stock number for the whole product (`products.stockQuantity`).
It cannot say which size is ready, so it can sell a size that is not there,
and a ring is either fully "ready" or fully "made to order".

**Decision.** Staff list the ready pieces of a product: the size, metal, and
stone of each, with a quantity. A customer who chooses one of them sees
"Готова до відправки"; any other choice is made to order with its usual time.

**Backend.**

1. A table `product_stock`: the product, the chosen option values, and the
   quantity, with a migration. A product without sizes or options has one row.
   The present `stockQuantity` moves to the default choice of each product,
   for staff to correct.
2. The cart decides `fromStock` for the chosen options, not for the product.
   When a ready piece runs out, the same choice becomes made to order if the
   product allows it. Engraving on a ready piece needs work, so it uses the
   piece from stock but adds the engraving time.
3. Checkout reserves the exact row, cancelling returns it, and two customers
   cannot buy the last one. Order items remember the row.
4. Storefront: which choices are ready. `inStock` and the size filter (U13)
   together find rings ready in that size. The dashboard warns about low stock
   by size.
5. Swagger, `docs/modules/catalog.md`, `cart.md`, `orders.md`,
   `storefront.md`, `docs/frontend.md`, unit and e2e tests.

**Frontend.**

1. Product editor: a "Готові вироби" table instead of one number.
2. Product page: sizes with a ready piece have a small mark, and the line under
   the price changes between "Готова до відправки" and the production time.
3. Cart and order: "Готова" or "Під замовлення" for each line.
4. Update the frontend docs.

**Check.** A ring ready in two of its sizes; the last piece bought by two
customers at once; cancelling; a product without options; moved old stock; set
discounts and saved carts.

## Found during the code review

Approved by the owner; fix them together with the first frontend work:

- Changing resins, printers, or print settings does not clear the storefront
  cache, so Lab prices can be out of date for about a minute (frontend
  `src/server/gateway/api.gateway.ts`, `CATALOG_RESOURCES`). Suggested: P3.
- The frontend `docs/modules/account.md` says sessions are checked with
  `getUser()`, but the code uses `getClaims()`. Suggested: P4.
