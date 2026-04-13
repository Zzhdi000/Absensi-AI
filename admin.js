import { db, auth } from './firebaseconfig.js';
import { 
    collection, query, where, getDocs, updateDoc, doc, onSnapshot, orderBy 
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";

import { 
    signOut, onAuthStateChanged 
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";

// admin.js
onAuthStateChanged(auth, (user) => {
    if (!user) {
        // Jika belum login, lempar ke index
        window.location.href = "index.html"; 
    } else {
        // Cek apakah emailnya adalah email saktimu (Admin)
        if (user.email === "naufalazzuhdi112005@gmail.com") {
            console.log("Akses Admin Diterima: " + user.email);
            loadAdminDashboard(); // Jalankan fungsi admin
        } else {
            // Jika siswa lain coba-coba masuk admin.html
            alert("Maaf, halaman ini khusus untuk Admin PTI.");
            window.location.href = "index.html"; 
        }
    }
});

// === 1. FUNGSI RESET DEVICE ID ===
window.resetDevice = async () => {
    const email = document.getElementById("targetEmail").value.trim();
    if (!email) return alert("Masukkan email siswa!");

    try {
        const q = query(collection(db, "users"), where("email", "==", email));
        const querySnapshot = await getDocs(q);

        if (querySnapshot.empty) return alert("Siswa tidak ditemukan!");

        querySnapshot.forEach(async (userDoc) => {
            await updateDoc(doc(db, "users", userDoc.id), { deviceId: null });
            alert(`✅ Perangkat ${email} berhasil di-reset!`);
            document.getElementById("targetEmail").value = "";
        });
    } catch (error) {
        alert("Gagal reset: " + error.message);
    }
};

// === FUNGSI LOGOUT ADMIN ===
window.logoutAdmin = async () => {
    // Tambah konfirmasi biar gak sengaja kepencet
    const yakin = confirm("Apakah Anda yakin ingin keluar dan kembali ke halaman login?");
    
    if (yakin) {
        try {
            // 1. Proses Sign Out dari Firebase
            await signOut(auth); 
            
            // 2. Arahkan kembali ke halaman utama (index.html)
            // Ini otomatis akan memicu showLoginForm() karena status auth berubah
            window.location.href = "index.html"; 
            
        } catch (error) {
            console.error("Gagal Logout:", error);
            alert("Terjadi kesalahan saat keluar.");
        }
    }
};

// === 2. REALTIME STATS & AUDIT (PERBAIKAN ERROR) ===
function loadAdminDashboard() {
    const statsEl = document.getElementById("adminStats");
    const auditEl = document.getElementById("auditInfo"); 
    
    // 1. Setting filter waktu untuk hari ini saja
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const q = query(
        collection(db, "attendance"), 
        where("waktu", ">=", today), 
        orderBy("waktu", "desc")
    );

    // 2. Listener Real-time
    onSnapshot(q, (snapshot) => {
        // UPDATE ANGKA RINGKASAN (Penting agar stats jalan)
        if (statsEl) {
            statsEl.innerText = snapshot.size; 
        }

        const deviceMap = {};
        snapshot.forEach(doc => {
            const data = doc.data();
            const dId = data.device_id || "Unknown";
            const name = data.nama || "Tanpa Nama";
            
            // Kelompokkan nama berdasarkan ID Perangkat
            if (!deviceMap[dId]) deviceMap[dId] = [];
            deviceMap[dId].push(name);
        });

        // 3. GENERATE HTML UNTUK AUDIT FRAUD
        let auditHTML = "";
        let foundFraud = false;

        for (const dId in deviceMap) {
            // Jika satu ID perangkat dipakai lebih dari 1 orang
            if (deviceMap[dId].length > 1) {
                foundFraud = true;
                auditHTML += `
                    <div class="mb-3 p-3 bg-orange-50 border-l-4 border-orange-500 rounded shadow-sm">
                        <p class="text-[10px] font-bold text-orange-600 uppercase mb-1">⚠️ Perangkat Berbagi (ID: ${dId.slice(0,8)})</p>
                        <p class="text-xs text-gray-700"><b>Digunakan oleh:</b> ${deviceMap[dId].join(", ")}</p>
                    </div>`;
            }
        }

        // Tampilkan hasil audit atau pesan aman
        if (auditEl) {
            auditEl.innerHTML = foundFraud ? auditHTML : `
                <div class="text-center py-4">
                    <p class="text-green-600 font-medium">✅ Semua perangkat aman (Mandiri)</p>
                </div>`;
        }
        
        console.log("Admin Dashboard Real-time: " + snapshot.size + " data terdeteksi.");
    });
}



// Jalankan saat halaman dibuka
loadAdminDashboard();