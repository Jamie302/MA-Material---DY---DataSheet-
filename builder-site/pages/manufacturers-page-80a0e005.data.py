user = frappe.session.user
is_admin = user == "Administrator"
if not is_admin and user != "Guest":
    is_admin = bool(frappe.db.exists("Has Role", {"parent": user, "parenttype": "User", "role": ["in", ["System Manager", "Website Manager"]]}))
data.upload_href = "/home#upload" if is_admin else "/login?redirect-to=/home"
