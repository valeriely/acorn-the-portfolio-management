# Acorn

A personal investment dashboard: stocks and ETFs across several brokerages,
bonds, and employer RSUs, consolidated into one view and reported in SGD while each holding
keeps its own trading currency.

Built for one person's own portfolio. There is no login, no multi-user anything,
and no brokerage integration — transactions are entered by hand and everything
else is derived from them. It does not track which brokerage holds what; it
tracks what you own, in total.

```bash
npm install
npm run dev        # http://localhost:3000
```

> **All data in this repository is fictional.** The app ships with a made-up
> sample portfolio (nine holdings, six bonds, five RSU grants across two
> companies, a stock split, part sales, and dividends) so every screen has
> something to show. No real positions, amounts or personal details are
> included.

On first run the sample portfolio is copied from `src/lib/seed-store.json` into
`data/store.json`, which is where your own entries are saved from then on.
`data/` is git-ignored, so your real figures never get committed. `POST
/api/reset` puts the sample portfolio back.

## Screenshots

All figures below come from the built-in sample portfolio.

**First visit.** Acorn asks what to call you, then welcomes you by name.

![Landing page: "Watch your acorns grow." with the name card](docs/screenshots/landing.png)

**Overview.** What it's worth, what you put in, how it has grown and what happened today, performance over time, and cards that expand into holdings, dividends and company equity.

![Overview](docs/screenshots/overview.png)

**Insights**, in two modes. *Squirrel mode* is six plain-English cards (hover one for what it means); *Owl mode* is the deep dive.

| | |
|---|---|
| ![Insights, Squirrel mode](docs/screenshots/analysis.png) | ![Insights, Owl mode](docs/screenshots/analysis-owl.png) |
| **Squirrel mode**: a quick look | **Owl mode**: where your money sits, concentration and benchmark tilt |
| ![Stock holdings](docs/screenshots/holdings.png) | ![Dividends](docs/screenshots/dividends.png) |
| **Stock holdings**: how you're doing, what you own, and every position, filterable by country | **Dividends**: your income goal, payouts by month, and what you keep after tax |
| ![Bonds](docs/screenshots/bonds.png) | ![Employer equity](docs/screenshots/equity.png) |
| **Bonds**: *Harvest* shows when your money comes back; *Stash* lists every bond | **Employer equity**: grants across two companies, vesting calendar and what you've sold |
| ![A holding](docs/screenshots/holding-detail.png) | ![Transactions](docs/screenshots/transactions.png) |
| **One holding**: price history with your entries marked | **Transactions**: every buy, sale, vest, dividend and bond, in one list |

---

## The screens

| Route | What it answers |
|---|---|
| first visit | A welcome page asks for your name, saved locally and used in greetings, then a short celebration. Click your name in the sidebar to change it |
| `/` | What is it worth, what did I put in, how much has it grown, and what happened today |
| `/holdings` | **Stock holdings.** How you're doing (worth now, what you paid, up or down, best and worst), what you own by holding and currency, and a sortable table you can filter by listing country (`?country=sg`) |
| `/holdings/[id]` | One position: price history with your own entries marked, and its full transaction record |
| `/analysis` | **Insights.** Squirrel mode: six plain-English cards (geography, currency, bonds, concentration, value at risk, dividends). Owl mode: a sector × region map with an optional look inside funds, concentration against a 20% limit, exposure and benchmark tilt, dividends by year, and Classifications (with your own sectors, regions and fund types). `?view=squirrel` / `?view=owl` opens either |
| `/equity` | Where every granted share is (held, sold, not vested yet), grant cards with progress rings, a 12-month vesting calendar, and a detail drawer per grant with its schedule, sales and activity |
| `/bonds` | **Harvest** (`?view=harvest`): a maturity ladder of when your money comes back, the next maturity, and coupons over the next 12 months. **Stash** (`?view=stash`): every bond with its yield to maturity, gain at maturity and time left, and how YTM is worked out |
| `/dividends` | Your dividend income goal and how close you are, income per year, a 12-month payouts chart (tap a month for details), payouts that should have arrived but aren't logged, what you keep after withholding tax, and where your dividends come from |
| `/transactions` | The source of truth. Add, edit, delete — everything else recalculates. Bond purchases are listed alongside, and `?type=dividend` opens it filtered |

Entering a transaction: the instrument field is a search box (type a ticker or
company name), **Fetch** fills the closing price for the date — or, for a
dividend, the payout that date belongs to, with the shares you held on the
ex-dividend date.

## How the numbers are worked out

**Transactions are the only stored truth.** Quantities, weighted-average cost,
market value, profit and loss, and every RSU figure are derived by replaying the
transaction list through `src/lib/engine.ts`. Nothing is cached in the store, so
editing a three-year-old purchase corrects every figure that depends on it.

Cost basis uses the **average-cost method**, and is carried in two currencies at
once: the instrument's own trading currency, so the average purchase price stays
meaningful to whoever placed the order, and SGD at the rate that applied on the
transaction date, so totals are honest about when money was actually converted.

| Transaction | Effect |
|---|---|
| Buy | Shares in; cost basis up by consideration plus fees |
| Sell | Shares out; releases basis at the weighted-average price and books the realised gain |
| Dividend | Income only. No change to share count or basis |
| RSU vest | Shares in, at the fair market value on the vesting day |
| Tax withholding | Shares surrendered to cover tax, disposed of at the same value |
| Stock split | Multiplies quantity, divides average price, leaves total cost unchanged |
| Fee / adjustment | A standalone cost attributed to the holding |

### Vested and unvested RSUs

Unvested shares have **no transaction** — they exist only on a grant's vesting
schedule. That is what makes double-counting structurally impossible rather than
a thing to be careful about: portfolio value is built from transactions, so
unvested shares cannot reach it. They are reported separately, always labelled
as not included.

Vested shares are ordinary holdings the moment a vest is recorded, and the
engine tracks how many shares currently held came from vesting, so "value of
vested shares" reflects what is still held rather than everything that has
ever vested.

## Bonds

A bond is stored as what you typed in: nickname, issuer, currency, quantity,
coupon rate, price paid, denomination (face value per bond, 1,000 by default),
purchase and maturity dates, and coupon frequency. Everything else (income,
yield to maturity, gain at maturity, the ladder and coupon calendar) is
worked out in `src/lib/bonds.ts`.

Adding a bond can start from its **ISIN**: Singapore Government Securities and
T-bills are looked up from MAS's public bonds-and-bills data, and US Treasuries
from TreasuryDirect. Lookups run on the server, are cached, and give up after 8
seconds; a failed lookup never stops a bond being saved.

## Dividend income

Expected income is today's shares × each holding's payouts over the last 12
months, converted to SGD, less withholding tax where the market takes it
(30% for US dividends, which Singapore has no treaty for; none for SGX). The
public payout history gives each payout's **ex-dividend date**; pay dates are
estimated at about three weeks later until a source of real pay dates exists.
A payout counts as missing only once its estimated pay date has passed. The
figures live in `src/lib/dividend-income.ts`.

## Market data

Live quotes, FX rates and daily closes come from a public endpoint with no API
key. Three layers keep the dashboard honest rather than blank when it is
unreachable: a short in-process cache, a last-known-good cache on disk
(`.cache/`), and manual price entry via `PUT /api/prices`. Anything not live is
flagged as stale in the interface instead of being passed off as current.

The portfolio value series values each position at that day's close and that
day's FX rate, carrying the last known close forward across days a given
exchange was shut.

## Analysis

Exposure is valued at today's market value in SGD. **ETFs are looked through**:
a fund's value is spread across sectors and regions by its published make-up
rather than counted as one "fund" slice. Stocks get their sector from Yahoo
Finance and their region from where they're listed; both can be changed on the
Analysis page, as can each ETF's fund type.

Fund and benchmark make-ups (S&P 500, FTSE All-World and common index funds)
are **approximate, dated snapshots** in `src/lib/reference.ts`, since no free
source provides them live. They move slowly, so they're fine for spotting
tilts; update them there when you want fresher numbers.

Concentration shows each holding's share of the portfolio, the top 1/3/5, and
an "effective number of holdings" (1 ÷ the sum of squared weights). A single
holding above 20% is flagged.

## Data and storage

Everything lives in `data/store.json`, written through a serialised
read-modify-write queue. It is plain JSON — readable, diffable, and trivially
backed up by copying the file, or with the **Export** / **Import** buttons in
the sidebar. Importing first saves a copy of the current data to
`data/backups/`.

`data/` and the price cache in `.cache/` are git-ignored: keep your own
portfolio out of version control and back it up separately.

```
src/lib/types.ts            domain model
src/lib/bonds.ts            bond maths (pure, unit tested)
src/lib/dividend-income.ts  dividend income, goal and payouts (pure, unit tested)
src/lib/holdings-view.ts    Stock holdings figures (pure, unit tested)
src/lib/engine.ts           transaction replay and all derived figures
src/lib/series.ts           portfolio value over time
src/lib/market.ts           quotes, FX and daily closes, with fallbacks
src/lib/validate.ts         input validation and referential integrity
src/lib/store.ts            file-backed persistence
```

Run the unit tests with `npm test` (Node's built-in test runner, no extra
packages) and the type check with `npm run typecheck`.

Referential integrity is enforced on delete: an instrument with transaction
history, or a grant with recorded vests, cannot be removed without dealing with
what points at it first.

## API

| Method | Route | |
|---|---|---|
| GET | `/api/portfolio` | store, market data and the computed snapshot |
| GET | `/api/series?range=1M…ALL` | portfolio value and cost basis over time |
| GET | `/api/instrument-series?id=&range=` | one instrument's closes |
| GET | `/api/quote?instrument=&date=` | closing price and FX rate on a past date |
| GET | `/api/lookup?q=` · `/api/symbol?symbol=` | symbol search and metadata |
| POST / PATCH / DELETE | `/api/transactions[/id]` | |
| POST / PATCH / DELETE | `/api/grants[/id]`, `/api/instruments[/id]` | |
| PUT | `/api/prices` | manual price override |
| GET | `/api/dividends` | projected dividend income from each holding's payout history |
| GET | `/api/dividends/income` | public payout history (about two years) for the Dividends page |
| POST | `/api/dividends/dismiss` | mark a missing payout as "not mine" |
| PUT / DELETE | `/api/dividend-goal` | save or remove your dividend income goal |
| POST / PATCH / DELETE | `/api/bonds[/id]` | |
| GET | `/api/bonds/lookup?isin=` | bond terms by ISIN (SGS, T-bills, US Treasuries) |
| GET / POST | `/api/backup` | export everything as one JSON file / import one (validated, current data saved first) |
| GET | `/api/analysis?benchmark=allworld\|sp500` | exposure, concentration, tilt and dividends by year |
| POST | `/api/classify` | fill in missing sectors, regions and ETF fund types |
| PUT | `/api/profile` | save the name used in greetings |
| POST | `/api/reset` | restore the example portfolio (keeps your name) |

## Design

A neutral near-black theme with a pixel-art acorn as its mark and one accent,
**Cyan Glow** (`#57C0D0`), from the Tidal palette below. Gain and loss are the
only other saturated colours, and every colour was checked for contrast against
the surfaces it sits on.

**Tidal** is the brand palette, used for the welcome page's long-exposure
streaks and the Overview's four grainy stat cards, which read as one continuous
strip:

| Name | Hex | | Name | Hex |
|---|---|---|---|---|
| Khaki Mist | `#9C9A6A` | | Lagoon Teal | `#2B8A9A` |
| Moss Shadow | `#4A4A2E` | | Sea Glass | `#3FA8A0` |
| Abyss | `#0C100E` | | Cyan Glow | `#57C0D0` |
| Deep Current | `#16357E` | | Fern | `#6F8A3A` |
| Electric Tide | `#1C3FB4` | | Sage Light | `#8E9450` |

Data colours mean the same thing on Bonds, Employer equity and Dividends:

| Colour | Means |
|---|---|
| Lagoon Teal, solid | money you have or receive: shares held, dividends that came in, coupons |
| Electric Tide, solid | your capital coming back: bond face value at maturity |
| Cyan Glow, dashed or as text | expected or upcoming, or worth a look |
| Khaki Mist | gone or a gap: shares sold, years with nothing maturing |
| a faint track | not yet, or nothing: unvested shares, empty months |

Solid means certain and dashed means expected. Green is only ever a gain and red
a loss, tax or cut, always with a + or − sign; amber means something needs a
look.

Interactions are animated with CSS only (buttons lift and press, pages rise
in), and everything that moves stops for anyone with Reduce Motion turned on.
The sidebar never needs scrolling: it tightens and drops optional extras on
shorter windows.

Charts are hand-built SVG rather than a charting library, so the marks follow
one spec: 2px lines, a 10% area wash clipped to the plot, hairline solid
gridlines, 8px markers with a 2px surface ring, and one direct label at the line
end instead of a value on every point. Each has a crosshair and tooltip,
responds to arrow keys, and — for the portfolio chart — a table view, so no
value is reachable only by hovering.

Type is the system sans (SF Pro on macOS), with tabular figures reserved for
columns that must line up and proportional figures for the large standalone
numbers.

## Known limits

- Sell transactions release basis at the position's weighted average rather
  than by identified tax lot. For Singapore tax purposes this is fine; it is
  not a substitute for lot-level reporting if you need it.
- There is no concept of which brokerage holds what. If that matters to you —
  say, for transfer-in-kind planning — it would need to be re-added as a
  per-transaction tag; it was deliberately left out to keep entry fast.
- The performance series charts value and cost basis. It is not a
  money-weighted or time-weighted return, so the header states market movement
  and contributions separately rather than implying a single return figure.
- Unvested RSU value is the current share price times unvested shares. It is
  a reference figure, not a forecast.
- Dividend pay dates and upcoming payouts are estimates (last year's payouts,
  about three weeks after each ex-date) until a source of announced dividends
  is added.
- Bond lookup by ISIN covers Singapore Government Securities, T-bills and US
  Treasuries. Singapore Savings Bonds, corporate bonds and other markets are
  entered by hand.
