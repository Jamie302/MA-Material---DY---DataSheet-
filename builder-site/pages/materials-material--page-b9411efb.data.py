materials = [
    {"slug": "silicon", "name": "Silicon", "text": "The standard semiconductor for most electronic parts. It is used in microcontrollers, operational amplifiers, voltage regulators, MOSFETs, diodes and transistors."},
    {"slug": "silicon-carbide", "name": "Silicon Carbide", "text": "A wide bandgap semiconductor that handles high voltage and high temperature. It is used in power MOSFETs and Schottky diodes for chargers, inverters and motor drives."},
    {"slug": "gallium-nitride", "name": "Gallium Nitride", "text": "A wide bandgap semiconductor that switches fast with low losses. It is used in power transistors for compact supplies, in RF amplifiers and in blue and white LEDs."},
    {"slug": "gallium-arsenide", "name": "Gallium Arsenide", "text": "A compound semiconductor with high electron mobility. It is used in RF amplifiers, microwave switches, infrared LEDs and laser diodes."},
    {"slug": "silicon-germanium", "name": "Silicon Germanium", "text": "An alloy of silicon and germanium that makes faster transistors on silicon wafers. It is used in RF transceivers, low noise amplifiers and high speed communication ICs."},
    {"slug": "germanium", "name": "Germanium", "text": "The material of many early transistors, with a lower forward voltage than silicon. It is used in signal diodes, older audio transistors and infrared detectors."},
    {"slug": "indium-phosphide", "name": "Indium Phosphide", "text": "A compound semiconductor for very high frequencies and for light at fibre optic wavelengths. It is used in laser diodes, photodetectors and millimetre wave amplifiers."},
    {"slug": "ceramic", "name": "Ceramic", "text": "An insulating material rather than a semiconductor. It is used in capacitors, resonators, filters, resistor bodies and packages for parts that run hot."},
]

args = frappe.form_dict
wanted = (args.get("material") or "").strip().lower()
# The editor and its preview have no material in the address: show Silicon there.
if not wanted or wanted.startswith("<"):
    wanted = "silicon"
q = (args.get("q") or "").strip()[:80]

current = None
others = []
for m in materials:
    if m["slug"] == wanted:
        current = m
    else:
        others.append({"name": m["name"], "url": "/materials/" + m["slug"]})

sheets = []
if current:
    others.append({"name": "All materials", "url": "/home#materials"})
    filters = {"collection": "Collection Datasheets", "published": 1, "data": ["like", "%\"" + current["name"] + "\"%"]}
    if q:
        filters["title"] = ["like", "%" + q + "%"]
    rows = frappe.db.get_all("Builder Collection Entry", fields=["title", "slug", "data", "creation"], filters=filters, order_by="creation desc", limit=100)
    for row in rows:
        extra = row.data or {}
        if isinstance(extra, str):
            extra = frappe.parse_json(extra) or {}
        if (extra.get("material_type") or "").lower() != current["name"].lower():
            continue
        sheets.append({
            "part": row.title,
            "maker": extra.get("manufacturer") or "",
            "kind": extra.get("category") or "",
            "added": str(row.creation)[:10],
            "page_url": "/datasheets/" + (row.slug or ""),
            "pdf_url": extra.get("pdf_link") or "",
        })

data.material_found = bool(current)
data.sheets = sheets
data.has_sheets = len(sheets) > 0
data.no_sheets = bool(current) and len(sheets) == 0
data.is_searching = bool(current and q)
data.search_term = q
data.other_materials = others

if current:
    data.title = current["name"] + " datasheets | datasheet.ma"
    data.material_name = current["name"]
    data.material_text = current["text"]
    data.clear_url = "/materials/" + current["slug"] + "#results"
    data.search_label = "Part number in " + current["name"]
    data.others_title = "Other material types"
    data.results_title = current["name"] + " datasheets"
    data.empty_title = "No " + current["name"] + " datasheets yet"
    data.empty_text = "Sheets are listed here as soon as they are added with this material type."
    if q:
        data.results_title = current["name"] + " results for " + q
        data.empty_title = "No " + current["name"] + " datasheet matches that"
        data.empty_text = "Check the part number, or try just the first few characters."
else:
    data.title = "Material not found | datasheet.ma"
    data.material_name = "Material not found"
    data.material_text = "There is no material type at this address. Pick one of the eight below."
    data.clear_url = "/home"
    data.search_label = "Part number"
    data.others_title = "Material types"
    data.results_title = ""
    data.empty_title = ""
    data.empty_text = ""

user = frappe.session.user
is_admin = user == "Administrator"
if not is_admin and user != "Guest":
    is_admin = bool(frappe.db.exists("Has Role", {"parent": user, "parenttype": "User", "role": ["in", ["System Manager", "Website Manager"]]}))
data.upload_href = "/home#upload" if is_admin else "/login?redirect-to=/home"
