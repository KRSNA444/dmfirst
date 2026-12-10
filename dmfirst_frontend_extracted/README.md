# DmFirst frontend assets (HAR extraction)

This package contains only static response bodies captured in the supplied HAR.
It does **not** contain the original backend source code, server configuration,
database, authentication system, or live API implementation.

## Extracted inventory
- HTML: 1
- JavaScript: 7
- CSS: 5
- Images/icons: 86
- Total saved files: 99

## Folder layout
- `site/` — first-party HTML, JS, CSS, favicon, and site assets.
- `external-assets/ossimg.dmfirst9acting.com/` — image assets served by the site's image host.

## Important limitations
- The captured JavaScript is a production build/minified bundle, not the original editable source project.
- The main JS bundle references additional lazy-loaded chunks that were not requested during this browser session.
- The page calls external API endpoints. API response bodies were intentionally excluded from this package; the live site may require its original API, authentication, and server configuration.
- This is an offline asset collection, not a guaranteed working local clone. Opening `site/index.html` directly may show a blank or incomplete page because API calls and missing chunks remain external.
- Only files returned in the HAR were extracted. No attempt was made to bypass login, security, or access controls.

## API endpoints observed (paths only; no request bodies or credentials)
- `OPTIONS api.dmfirst9api.com/api/webapi/GetAllGameList`
- `OPTIONS api.dmfirst9api.com/api/webapi/GetBannerList`
- `OPTIONS api.dmfirst9api.com/api/webapi/GetDailyProfitRank`
- `OPTIONS api.dmfirst9api.com/api/webapi/GetElectronWithChildGame`
- `OPTIONS api.dmfirst9api.com/api/webapi/GetGameCategoryList`
- `OPTIONS api.dmfirst9api.com/api/webapi/GetHomeSettings`
- `OPTIONS api.dmfirst9api.com/api/webapi/GetPwaDomainList`
- `OPTIONS api.dmfirst9api.com/api/webapi/GetSiteMessageList`
- `POST api.dmfirst9api.com/api/webapi/GetAllGameList`
- `POST api.dmfirst9api.com/api/webapi/GetBannerList`
- `POST api.dmfirst9api.com/api/webapi/GetDailyProfitRank`
- `POST api.dmfirst9api.com/api/webapi/GetElectronWithChildGame`
- `POST api.dmfirst9api.com/api/webapi/GetGameCategoryList`
- `POST api.dmfirst9api.com/api/webapi/GetHomeSettings`
- `POST api.dmfirst9api.com/api/webapi/GetPwaDomainList`
- `POST api.dmfirst9api.com/api/webapi/GetSiteMessageList`

No relative JS imports were detected as missing among the captured JS files; dynamic chunks may still be requested at runtime.
