args = frappe.form_dict
q = (args.get("q") or "").strip()[:80]
category = (args.get("category") or "").strip()[:80]
manufacturer = (args.get("manufacturer") or "").strip()[:80]
material = (args.get("material") or "").strip()[:80]
prefix = (args.get("prefix") or "").strip()[:1].upper()

filters = {"collection": "Collection Datasheets", "published": 1}
or_filters = {}
if prefix:
    filters["title"] = ["like", prefix + "%"]
if q:
    or_filters = {"title": ["like", "%" + q + "%"], "data": ["like", "%" + q + "%"]}
elif category:
    filters["data"] = ["like", "%" + category + "%"]
elif manufacturer:
    filters["data"] = ["like", "%" + manufacturer + "%"]
elif material:
    filters["data"] = ["like", "%\"" + material + "\"%"]

rows = frappe.db.get_all("Builder Collection Entry", fields=["title", "slug", "data", "creation"], filters=filters, or_filters=or_filters, order_by="creation desc", limit=100)

sheets = []
for row in rows:
    extra = row.data or {}
    if isinstance(extra, str):
        extra = frappe.parse_json(extra) or {}
    maker = extra.get("manufacturer") or ""
    kind = extra.get("category") or ""
    substance = extra.get("material_type") or ""
    note = extra.get("description") or ""
    if q and q.lower() not in " ".join([row.title or "", maker, kind, substance, note]).lower():
        continue
    if category and kind.lower() != category.lower():
        continue
    if manufacturer and maker.lower() != manufacturer.lower():
        continue
    if material and substance.lower() != material.lower():
        continue
    sheets.append({
        "part": row.title,
        "maker": maker,
        "kind": ", ".join([part for part in [kind, substance] if part]),
        "note": note,
        "added": str(row.creation)[:10],
        "page_url": "/datasheets/" + (row.slug or ""),
        "pdf_url": extra.get("pdf_link") or "",
    })

searching = bool(q or category or manufacturer or material or prefix)
data.sheets = sheets
data.has_sheets = len(sheets) > 0
data.no_sheets = len(sheets) == 0
data.is_searching = searching
data.search_term = q

if q:
    data.results_title = "Results for " + q
elif category:
    data.results_title = category + " datasheets"
elif manufacturer:
    data.results_title = manufacturer + " datasheets"
elif material:
    data.results_title = material + " datasheets"
elif prefix:
    data.results_title = "Part numbers starting with " + prefix
else:
    data.results_title = "New datasheets"

if q or prefix:
    data.empty_title = "No datasheet matches that yet"
    data.empty_text = "Check the part number, or try just the first few characters."
elif searching:
    data.empty_title = "No datasheets here yet"
    data.empty_text = "Try another material, category or manufacturer, or search by part number."
else:
    data.empty_title = "No datasheets uploaded yet"
    data.empty_text = "New sheets are listed here as soon as they are added."

user = frappe.session.user
is_admin = user == "Administrator"
if not is_admin and user != "Guest":
    is_admin = bool(frappe.db.exists("Has Role", {"parent": user, "parenttype": "User", "role": ["in", ["System Manager", "Website Manager"]]}))
data.is_admin = is_admin
data.upload_href = "#upload" if is_admin else "/login?redirect-to=/home"
