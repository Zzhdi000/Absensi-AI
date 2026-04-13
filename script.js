import { db, auth } from './firebaseconfig.js';
import { 
    collection, addDoc, serverTimestamp, query, orderBy, onSnapshot, doc, getDoc, setDoc 
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";
import { 
    signInWithEmailAndPassword, onAuthStateChanged, signOut 
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";


// === KONFIGURASI ===
const modelURL = "https://teachablemachine.withgoogle.com/models/L_fyDQAXM/model.json";
const metadataURL = "https://teachablemachine.withgoogle.com/models/L_fyDQAXM/metadata.json";

// Koordinat Target (Ubah ke koordinat lokasi pengujianmu)
const TARGET_LAT = -7.3001; 
const TARGET_LON = 112.6738;
//const MAX_DISTANCE = 0.1; // 100 meter
const MAX_DISTANCE = 100.0;

let model, webcam, isModelReady = false;
let isLocationValid = false;
let isDeviceValid = false;

let stableLabel = null;
let stableCount = 0;
let demoLock = {};

const CONFIDENCE_THRESHOLD = 0.8;
const REQUIRED_STABLE_COUNT = 3;
const DEMO_COOLDOWN = 60 * 1000;

// === EXPOSE KE WINDOW ===
window.login = login;
window.logout = logout;
window.exportExcel = exportExcel;


// === 1. MONITOR STATUS LOGIN ===
onAuthStateChanged(auth, async (user) => {
    if (user) {
        console.log("User terdeteksi:", user.email);
        await handleDeviceBinding(user);
        checkLocation(); 
        showApp();
    } else {
        showLoginForm();
    }
});

async function handleDeviceBinding(user) {
    // 1. Ambil atau buat ID perangkat unik untuk browser ini
    let deviceId = localStorage.getItem("my_device_id");
    if (!deviceId) {
        deviceId = "DEV-" + Math.random().toString(36).substr(2, 9);
        localStorage.setItem("my_device_id", deviceId); // Simpan agar tidak berubah saat refresh
    }

    const userRef = doc(db, "users", user.uid);
    try {
        const userSnap = await getDoc(userRef);
        
        if (userSnap.exists()) {
            const registeredId = userSnap.data().deviceId;
            
            // 2. Cek apakah akun sudah terkunci di perangkat lain
            if (registeredId && registeredId !== deviceId) {
                alert("❌ Akun ini sudah terikat di HP lain!");
                window.logout(); // Pastikan fungsi logout() sudah tersedia
                return;
            }
            
            // Jika ID cocok atau belum ada ID terdaftar, anggap valid
            isDeviceValid = true;
        } else {
            // 3. Jika user baru pertama kali login, daftarkan dengan role 'student'
            await setDoc(userRef, {
                email: user.email,
                deviceId: deviceId, // Pakai 'deviceId', bukan 'currentDeviceId' agar tidak error ✅
                role: "student" 
            });
            isDeviceValid = true;
        }

        // 4. Update tampilan status di UI
        const devStatus = document.getElementById("deviceStatus");
        if (devStatus) {
            devStatus.innerText = "Terverifikasi (" + deviceId.slice(0, 8) + ")";
            devStatus.classList.add("text-green-600");
        }
        
    } catch (e) {
        console.error("Binding Error:", e);
    }
}

// === 2. FUNGSI LOGIN & LOGOUT ===
// === VALIDASI JAM (07:00 - 08:00) ===
function isTimeValid() {
    //const now = new Date();
    //const hour = now.getHours();
    //return hour >= 7 && hour < 8; // Bisa disesuaikan
    return true;
}

async function login(e) {
    e.preventDefault();
    const email = document.getElementById("username").value;
    const pass = document.getElementById("password").value;

    try {
        await signInWithEmailAndPassword(auth, email, pass);
    } catch (error) {
        alert("Login Gagal: " + error.message);
    }
}

async function logout() {
    await signOut(auth);
    location.reload();
}

// PERBAIKAN ERROR NULL PROPERTY: Menambahkan tanda ?. 
function showApp() {
    const loginForm = document.getElementById("loginForm");
    const mainContent = document.getElementById("mainContent");
    const logoutBtn = document.getElementById("logoutBtn");
    const adminBtn = document.getElementById("adminLink");

    if (loginForm) loginForm.style.display = "none";
    if (mainContent) mainContent.style.display = "grid";
    if (logoutBtn) logoutBtn.style.display = "block";
    
    // === FITUR: TAMPILKAN TOMBOL ADMIN HANYA UNTUK ANDA ===
    if (auth.currentUser && auth.currentUser.email === "naufalazzuhdi112005@gmail.com") {
        if (adminBtn) adminBtn.style.display = "block";
        console.log("Mode Admin Aktif di Halaman Absen");
    }

    window.scrollTo(0, 0);
    initAI(); 
    loadPredictions();
}
function showLoginForm() {
    const loginForm = document.getElementById("loginForm");
    const mainContent = document.getElementById("mainContent");
    const logoutBtn = document.getElementById("logoutBtn");
    const adminBtn = document.getElementById("adminLink");


    if (loginForm) loginForm.style.display = "block";
    if (mainContent) mainContent.style.display = "none";
    if (logoutBtn) logoutBtn.style.display = "none";
    if (adminBtn) adminBtn.style.display = "none";
}

// === 3. GPS LOGIC ===
function checkLocation() {
    if (!navigator.geolocation) return;

    navigator.geolocation.getCurrentPosition((pos) => {
        const dist = getDistance(pos.coords.latitude, pos.coords.longitude, TARGET_LAT, TARGET_LON);
        const statusEl = document.getElementById("locationStatus");
        
        isLocationValid = dist <= MAX_DISTANCE;
        if(statusEl) {
            statusEl.innerText = isLocationValid ? "✅ Lokasi Sesuai" : "❌ Di Luar Radius";
            statusEl.className = isLocationValid ? "text-xs font-medium text-green-600" : "text-xs font-medium text-red-600";
        }
    }, (err) => {
        console.error("GPS Error:", err);
    });
}

function getDistance(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
}

// === 4. AI LOGIC ===
async function initAI() {
    if (isModelReady || !window.tf || !window.tmImage) {
        if (!window.tf) setTimeout(initAI, 500);
        return;
    }
    try {
        model = await window.tmImage.load(modelURL, metadataURL);
        webcam = new window.tmImage.Webcam(224, 224, true); 
        await webcam.setup(); await webcam.play();
        document.getElementById("webcam").innerHTML = "";
        document.getElementById("webcam").appendChild(webcam.canvas);
        isModelReady = true;
        window.requestAnimationFrame(loop);
    } catch (e) { console.error(e); }
}

async function loop() {
    if(webcam) { webcam.update(); await predict(); }
    window.requestAnimationFrame(loop);
}

async function predict() {
    if (!isModelReady || !isLocationValid || !isDeviceValid) return;
    const prediction = await model.predict(webcam.canvas);
    const best = prediction.reduce((a, b) => a.probability > b.probability ? a : b);

    if (best.probability < CONFIDENCE_THRESHOLD || best.className === "Kosong") {
        stableLabel = null; stableCount = 0; return;
    }

    if (stableLabel === best.className) stableCount++;
    else { stableLabel = best.className; stableCount = 1; }

    if (stableCount >= REQUIRED_STABLE_COUNT) {
        const now = Date.now();
        if (!demoLock[stableLabel] || now - demoLock[stableLabel] > DEMO_COOLDOWN) {
            // FITUR: CEK JAM
            if (!isTimeValid()) {
                document.getElementById("result").innerHTML = "⚠️ Absen sudah ditutup!";
                return;
            }
            demoLock[stableLabel] = now;
            // FITUR 3: SNAPSHOT BUKTI (Ambil gambar dari canvas)
            const photoData = webcam.canvas.toDataURL("image/jpeg");
            await simpanAbsensi(stableLabel, best.probability, photoData);
            playSuccessSound(); // FITUR: AUDIO
        }
    }
}

async function simpanAbsensi(namaSiswa, akurasi, foto, isManual = false) {
    try {
        const user = auth.currentUser;
        const sekarang = new Date();
        const jam = sekarang.getHours();
        const menit = sekarang.getMinutes();

        // LOGIKA STATUS: Terlambat jika di atas jam 08:00
        // Kamu bisa sesuaikan waktunya di sini
        let statusAbsen = "Hadir";
        if (jam > 8 || (jam === 8 && menit > 0)) {
            statusAbsen = "Terlambat";
        }

        // LOGIKA KETERANGAN: Pakai HP sendiri atau bantuan Guru
        // Kita cek dari parameter isManual atau email login
        let infoKeterangan = isManual ? "Via HP Guru" : "Mandiri (HP Siswa)";

        await addDoc(collection(db, "attendance"), {
            nama: namaSiswa,
            akurasi: (akurasi * 100).toFixed(2) + "%",
            waktu: serverTimestamp(),
            status: statusAbsen, // Muncul "Hadir" atau "Terlambat"
            keterangan: infoKeterangan, // Muncul "Mandiri" atau "Via HP Guru"
            foto_bukti: foto,
            device_id: localStorage.getItem("my_device_id") || "Unknown"
        });

        // Tampilan Feedback di UI
        const resEl = document.getElementById("result");
        if (resEl) {
            const warnaStatus = statusAbsen === "Terlambat" ? "text-red-600" : "text-green-600";
            resEl.innerHTML = `
                <div class="flex flex-col items-center justify-center gap-1">
                    <div class="flex items-center gap-2">
                        <span>✅</span>
                        <span class="text-blue-600 font-bold">${namaSiswa}</span>
                        <span>Berhasil!</span>
                    </div>
                    <span class="${warnaStatus} text-xs font-semibold">[ Status: ${statusAbsen} ]</span>
                </div>
            `;
        }
    } catch (e) {
        console.error("Save Error:", e);
    }
}

function exportExcel() {
    const table = document.getElementById("predictionTable");
    const wb = XLSX.utils.table_to_book(table, {sheet: "Laporan Absensi"});
    XLSX.writeFile(wb, `Absensi_SIAKAD_${new Date().toLocaleDateString()}.xlsx`);
}

function playSuccessSound() {
    const msg = new SpeechSynthesisUtterance(" Absensi Berhasil");
    msg.lang = 'id-ID'; window.speechSynthesis.speak(msg);
}

// === 5. REALTIME TABLE ===
function loadPredictions() {
    const tableBody = document.getElementById("predictionTable");
    if (!tableBody) return;

    const q = query(collection(db, "attendance"), orderBy("waktu", "desc"));

    onSnapshot(q, (snapshot) => {
        tableBody.innerHTML = "";
        let no = 1;
        snapshot.forEach((doc) => {
            const data = doc.data();
            const baris = `
          <tr class="border-b text-xs sm:text-sm">
        <td class="p-3 text-center">${no++}</td>
        <td class="p-3 font-medium">${data.nama}</td>
        <td class="p-3 text-center text-blue-600">${data.akurasi}</td>
        <td class="p-3">${data.waktu ? new Date(data.waktu.seconds * 1000).toLocaleTimeString('id-ID') : '...'}</td>
        <td class="p-3">
            <div class="flex flex-col">
                <span class="font-bold ${data.status === 'Terlambat' ? 'text-red-500' : 'text-green-500'}">${data.status}</span>
                <span class="text-[10px] text-gray-400">${data.keterangan || "-"}</span>
            </div>
        </td>
    </tr>
`;
            tableBody.innerHTML += baris;
        });
    });
}
