
const SUPABASE_URL = 'https://apenjiggxlovqkjnyfvq.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_8ILy6xNMHfbSDy7ndLll9g_Xog16tu-';

const supabaseProvider = window.Supabase || window.supabase || globalThis.Supabase;
const supabaseClient = supabaseProvider
    ? supabaseProvider.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    : null;

if (!supabaseClient) {
    console.error('[app] Supabase library failed to load (supabase.js).');
}


let isCameraActive = false;
let currentCoords = null;   
let geofenceInfo = null;     

const video = document.createElement('video');
const cameraBox = document.querySelector('.camera-box');
const locationDisplay = document.getElementById('location-display');
const geofenceDisplay = document.getElementById('geofence-display');
const cameraStatusDisplay = document.getElementById('camera-status-display');


async function startVideo() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: 'user',
                width: { ideal: 720 },
                height: { ideal: 720 }
            }
        });
        video.srcObject = stream;
        video.setAttribute('playsinline', '');
        video.muted = true;
        video.autoplay = true;

        if (cameraBox) {
            cameraBox.innerHTML = '';
            cameraBox.appendChild(video);
        }
        isCameraActive = true;

        if (cameraStatusDisplay) {
            cameraStatusDisplay.textContent = 'Ready ✓';
            cameraStatusDisplay.style.color = '#2e7d32';
        }

        video.addEventListener('loadedmetadata', () => {
            video.play().catch((e) => console.warn('video.play() failed:', e));
        });
    } catch (err) {
        console.error('Camera unavailable:', err);
        isCameraActive = false;

        if (cameraBox) {
            cameraBox.innerHTML = `<div class="camera-placeholder-text">Camera unavailable.<br>You can still time in/out without a photo.</div>`;
        }
        if (cameraStatusDisplay) {
            cameraStatusDisplay.textContent = 'Unavailable';
            cameraStatusDisplay.style.color = '#ff6b6b';
        }
    }
}

// --- CLOCK (12-hour AM/PM format) ---
function updateTime() {
    const timeDisplay = document.getElementById('time-display');
    if (timeDisplay) {
        timeDisplay.textContent = formatTime12Hour(new Date());
    }
}

// --- GPS + REVERSE GEOCODING (Mapbox) + GEOFENCE (single premise) ---
function initLocation() {
    if (!locationDisplay) return;
    if (!navigator.geolocation) {
        locationDisplay.textContent = 'GPS not supported by browser.';
        return;
    }

    locationDisplay.textContent = 'Locating...';

    navigator.geolocation.watchPosition(
        async (position) => {
            const lat = position.coords.latitude;
            const lng = position.coords.longitude;
            currentCoords = { lat, lng };

            // --- PRECISE LOCATION NAME (geo-utils.js -> Mapbox Geocoding API) ---
            locationDisplay.textContent = await reverseGeocode(lat, lng);

            // --- GEOFENCE CHECK AGAINST THE COMPANY PREMISE ---
            await checkGeofence();
        },
        (err) => {
            locationDisplay.textContent = 'Location denied by user.';
            geofenceDisplay.textContent = 'Unavailable';
            console.warn('Location error:', err.message);
        },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
}

async function checkGeofence() {
    if (!currentCoords || !supabaseClient) return;

    try {
        const { data, error } = await supabaseClient.rpc('check_geofence', {
            p_lat: currentCoords.lat,
            p_lng: currentCoords.lng
        });
        if (error) throw error;

        geofenceInfo = data && data[0] ? data[0] : null;

        if (geofenceInfo) {
            if (geofenceInfo.inside) {
                geofenceDisplay.textContent = `${geofenceInfo.premise_name} ✓`;
                geofenceDisplay.style.color = '#2e7d32';
            } else {
                geofenceDisplay.textContent = `Outside ${geofenceInfo.premise_name} (${geofenceInfo.distance_m.toFixed(0)}m)`;
                geofenceDisplay.style.color = '#ff6b6b';
            }
        }
    } catch (err) {
        console.error('Geofence check error:', err);
        geofenceDisplay.textContent = 'Geofence check failed';
    }
}

// --- CAPTURE + UPLOAD PHOTO (mirrored, no face matching) ---
async function captureAndUploadPhoto(employeeName) {
    if (!isCameraActive || video.readyState < 2 || !supabaseClient) return null;

    const canvas = document.getElementById('capture-canvas');
    const context = canvas.getContext('2d');
    context.save();
    context.translate(canvas.width, 0);
    context.scale(-1, 1); // mirror to match what the user sees on screen
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    context.restore();

    return new Promise((resolve) => {
        canvas.toBlob(async (blob) => {
            if (!blob) return resolve(null);
            const fileName = `${employeeName.replace(/\s+/g, '_')}_${Date.now()}.jpg`;
            try {
                const { error } = await supabaseClient.storage
                    .from('attendance-photos')
                    .upload(fileName, blob, { contentType: 'image/jpeg' });
                if (error) throw error;

                const { data } = supabaseClient.storage
                    .from('attendance-photos')
                    .getPublicUrl(fileName);
                resolve(data.publicUrl);
            } catch (err) {
                console.error('Photo upload failed:', err.message);
                resolve(null);
            }
        }, 'image/jpeg');
    });
}

// --- SHARED ATTENDANCE HANDLER ---
async function handleAttendance(type, button) {
    const timeDisplay = document.getElementById('time-display')?.textContent;
    const nameInput = document.getElementById('employeeName');
    const employeeName = nameInput ? nameInput.value.trim() : '';

    if (!employeeName) {
        alert('Please enter your name.');
        return;
    }
    if (!supabaseClient) {
        alert('App is not connected to the database. Please check your connection and reload.');
        return;
    }
    if (!currentCoords) {
        alert('Waiting for GPS location. Please wait and try again.');
        return;
    }

    const originalText = button.textContent;
    button.textContent = 'Processing... Please wait.';
    button.disabled = true;

    try {
        // Camera is optional - photoUrl may be null and that's fine.
        const photoUrl = await captureAndUploadPhoto(employeeName);

        const { data, error } = await supabaseClient.rpc('log_attendance', {
            p_name: employeeName,
            p_type: type,
            p_time: timeDisplay,
            p_lat: currentCoords.lat,
            p_lng: currentCoords.lng,
            p_location_name: locationDisplay.textContent,
            p_photo_url: photoUrl
        });

        if (error) throw error;

        const result = data && data[0];
        if (result && result.success) {
            alert(`${type} logged successfully!`);
            nameInput.value = '';
        } else {
            alert(`Failed: ${result ? result.message : 'Unknown error'}`);
        }
    } catch (err) {
        console.error(`Error logging ${type}:`, err);
        alert(`Failed to save: ${err.message}`);
    } finally {
        button.textContent = originalText;
        button.disabled = false;
    }
}

document.getElementById('btn-timein')?.addEventListener('click', (e) => handleAttendance('Time In', e.target));
document.getElementById('btn-timeout')?.addEventListener('click', (e) => handleAttendance('Time Out', e.target));

// --- INIT ---
window.addEventListener('DOMContentLoaded', () => {
    updateTime();
    setInterval(updateTime, 1000);
    initLocation();
    startVideo();
});