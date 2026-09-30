DED MERPOS Validation Keyword - Updated

Inputs:
- DED_PATH: mandatory
- MERCHANT_ID: mandatory
- POSTING_DATE: optional
- NEXT_PAGE_XPATH: optional

Behavior:
- Date supplied: collect ALL records matching Merchant + Date across ALL DED files.
- Date omitted: collect ALL Merchant records across ALL DED files and ALL dates.
- Never stop at the first file/match.
- Compare application amount against ALL collected DED amounts.
- Any exact amount match = PASS.
- No amount match = FAIL.
- Result details contain all candidates and the matched candidate.
