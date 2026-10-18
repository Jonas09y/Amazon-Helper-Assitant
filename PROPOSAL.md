# Proposal: SnapList — a faster way to prepare Amazon listings

## The problem

Listing products on Amazon takes a lot of time:

- Taking photos, then removing the background and resizing every image by hand.
- Writing a title, 5 bullet points, a description and keywords for each item.
- Keeping track of items that have **no barcode**.
- Figuring out whether a product is already sold on Amazon.

## The solution

**SnapList** is a free app that runs in the phone's browser. It does the slow, repetitive work so you only have to review and upload.

🔗 **Open it here:** https://jonas09y.github.io/Amazon-Helper-Assitant/

## 🔒 You stay in control — no account access needed

> **SnapList never connects to your Amazon account.** No passwords, no logins, no API access.

- All photos and product information are saved **only on the device** that uses the app.
- Nothing is uploaded to any server.
- The app prepares a ZIP file. **You** decide what to upload to Seller Central, and you do it yourself.

## How it works

| Step | What happens | Time |
|---|---|---|
| 1. 📷 **Take photos** | Snap 1–9 photos of the item with the phone. | ~30 sec |
| 2. ✂️ **Automatic clean-up** | Background removed, pure white background, 2000×2000 px, product centered. Exactly what Amazon requires for the main image. | automatic |
| 3. ✨ **Listing written** *(optional AI)* | Title, 5 bullet points, description, search keywords, category and a price hint. | ~10 sec |
| 4. 🔎 **Check Amazon** | One tap searches Amazon. If the product already exists, save its ASIN and sell on that listing (**no barcode needed**). | ~1 min |
| 5. 🏷️ **Label it** | Each item gets a SKU and a printable QR label. Scan it later to find the item instantly. | automatic |
| 6. 📦 **Export** | One ZIP: an Excel sheet with all the text, plus photos already named for Amazon's bulk image upload. | 1 click |

**Before:** 20–30 minutes per product. **With SnapList:** about 3–5 minutes per product.

## Products without a barcode

| Situation | What to do |
|---|---|
| The product is **already on Amazon** | Use its **ASIN** → "Sell this product". No barcode needed. |
| A **new / generic / handmade** product | Request a free **GTIN exemption** in Seller Central, then create the listing with the text from SnapList. |

## Cost

| Item | Cost |
|---|---|
| The app | **$0** |
| Hosting (GitHub Pages) | **$0** |
| Background removal | **$0** (runs on the phone) |
| AI listing writer (Google Gemini) | **$0** with the free tier |
| Optional: light box for better photos | ~$25–40 one time |

## What I need from you

1. Try it with **5 products** this week.
2. Tell me what to change. The app can be adapted to your exact workflow.

---

*Built by your nephew 🙂*
