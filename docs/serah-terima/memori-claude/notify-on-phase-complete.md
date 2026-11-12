---
name: notify-on-phase-complete
description: "Kirim PushNotification setiap kali satu phase/sub-fase pekerjaan selesai, karena pemilik sering pindah window"
metadata:
  node_type: memory
  type: feedback
  originSessionId: b4057cb2-4b57-48ce-be0a-015db3806753
  modified: 2026-10-24T03:28:27.500Z
---

Kirim `PushNotification` (status proactive, satu baris, <200 karakter) setiap kali satu phase atau sub-fase selesai (mis. "14.5 merged", "audit 14.4 selesai", atau berhenti di titik BERHENTI yang butuh keputusan pemilik).

**Why:** pemilik sering berpindah window saat pekerjaan berjalan dan perlu tahu kapan harus follow up.

**How to apply:** panggil di akhir sub-fase (setelah merge/PR) dan saat berhenti menunggu keputusan; awali dengan hal yang harus ditindaklanjuti. Bukan untuk setiap irisan kecil kecuali pemilik meminta.
