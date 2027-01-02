collections = data.builder_collections or {}
entry = collections.get("entry") or {}
material = (entry.get("material_type") or "").strip()
own_slug = entry.get("slug") or ""

related = []
if material and own_slug:
    rows = frappe.db.get_all(
        "Builder Collection Entry",
        fields=["title", "slug", "data"],
        filters={
            "collection": "Collection Datasheets",
            "published": 1,
            "slug": ["!=", own_slug],
            "data": ["like", "%\"" + material + "\"%"],
        },
        order_by="creation desc",
        limit=50,
    )
    for row in rows:
        extra = row.data or {}
        if isinstance(extra, str):
            extra = frappe.parse_json(extra) or {}
        if (extra.get("material_type") or "").strip().lower() != material.lower():
            continue
        related.append({
            "part": row.title,
            "maker": extra.get("manufacturer") or "",
            "kind": extra.get("category") or "",
            "page_url": "/datasheets/" + (row.slug or ""),
            "pdf_url": extra.get("pdf_link") or "",
        })
        if len(related) == 6:
            break

known = ["silicon", "silicon-carbide", "gallium-nitride", "gallium-arsenide", "silicon-germanium", "germanium", "indium-phosphide", "ceramic"]
material_slug = material.lower().replace(" ", "-")
data.related_sheets = related
data.has_related = len(related) > 0
data.related_title = "More " + material + " datasheets"
data.has_material_page = material_slug in known
data.material_url = "/materials/" + material_slug
data.material_link_text = "All " + material + " datasheets"
