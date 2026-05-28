// --- SUPABASE CONFIGURATION ---
const SUPABASE_URL = 'https://apenjiggxlovqkjnyfvq.supabase.co'; 
const SUPABASE_ANON_KEY = 'sb_publishable_8ILy6xNMHfbSDy7ndLll9g_Xog16tu-';

const supabaseProvider = window.Supabase || window.supabase || globalThis.Supabase;

let supabase;

if (supabaseProvider) {
    supabase = supabaseProvider.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
} else {
    supabase = { from: () => ({ insert: () => console.warn("Supabase not loaded!") }) };
}

// Ensure both script references work smoothly
const supabaseClient = supabase;

// ---  DOM ELEMENTS ---
//  SECURITY STATE TRACKING
let isCameraActive = false;
const cameraBox = document.querySelector('.camera-box');
const locationDisplay = document.getElementById('location-display');
const video = document.createElement('video');

// --- WEBCAM INITIALIZATION ---
async function startVideo() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
            video: { width: 720, height: 560 } 
        });
        video.srcObject = stream;
        video.setAttribute('playsinline', '');
        video.autoplay = true;
        
        if (cameraBox) {
            cameraBox.innerHTML = '';
            cameraBox.appendChild(video);
        }
        console.log("Webcam successfully started!");
        isCameraActive = true; //  SUCCESS: Camera is officially live!
    } catch (err) {
        console.error("Webcam Access Error: ", err);
        isCameraActive = false; //  FAILURE: Camera is blocked or missing
        if (cameraBox) {
            cameraBox.innerHTML = `<div class='camera-placeholder-text' style='color: #ff6b6b;'>Camera Error: ${err.message}</div>`;
        }
    }
}

// --- CLOCK FUNCTION (STRAY SLASH REMOVED) ---
function updateTime() {
    const timeDisplay = document.getElementById('time-display');
    if (timeDisplay) {
        const now = new Date();
        timeDisplay.textContent = now.toLocaleTimeString();
    }
}

// --- GPS TRACKING WITH REVERSE GEOCODING ---
function initLocation() {
    if (locationDisplay) {
        if (navigator.geolocation) {
            locationDisplay.textContent = "Locating...";

            navigator.geolocation.getCurrentPosition(
                async (position) => {
                    const lat = position.coords.latitude;
                    const lng = position.coords.longitude;

                    try {
                        // Fetch readable address from OpenStreetMap (Free Reverse Geocoding)
                        const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`);
                        const data = await response.json();
                        
                        if (data && data.display_name) {
                            // Get a shortened version of the address so it fits nicely on screen
                            const addressParts = data.address;
                            const shortAddress = [
                                addressParts.amenity || addressParts.building || addressParts.road,
                                addressParts.neighbourhood || addressParts.suburb || addressParts.village,
                                addressParts.city || addressParts.municipality
                            ].filter(Boolean).join(', ');

                            // Display the readable address, but keep coordinates hidden in a dataset just in case
                            locationDisplay.textContent = shortAddress || data.display_name;
                        } else {
                            // Fallback if geocoding fails
                            locationDisplay.textContent = `Lat: ${lat.toFixed(4)}, Lng: ${lng.toFixed(4)}`;
                        }
                    } catch (geocodeError) {
                        console.error("Geocoding error:", geocodeError);
                        // Fallback to raw coordinates if network fails
                        locationDisplay.textContent = `Lat: ${lat.toFixed(4)}, Lng: ${lng.toFixed(4)}`;
                    }
                },
                (err) => {
                    locationDisplay.textContent = "Location denied by user.";
                    console.warn("Location error:", err.message);
                }
            );
        } else {
            locationDisplay.textContent = "GPS not supported by browser.";
        }
    }
}
// ---  APP INITIALIZATION ---
window.addEventListener('DOMContentLoaded', () => {
    updateTime();
    setInterval(updateTime, 1000); // Keep the clock ticking every second smoothly
    initLocation();
    startVideo();
});
// ---  BUTTON CLICK HANDLERS ---

// Helper function to capture frame from video and upload to Supabase Storage
async function captureAndUploadPhoto(employeeName) {
    const canvas = document.getElementById('capture-canvas');
    if (!canvas || !video) return null;

    const context = canvas.getContext('2d');
    // Draw the current video frame onto the hidden canvas
    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    // Convert canvas image into a data Blob (file object)
    return new Promise((resolve) => {
        canvas.toBlob(async (blob) => {
            if (!blob) {
                console.error("Failed to capture image blob.");
                resolve(null);
                return;
            }

            // Create a unique filename using employee name and current timestamp
            const fileName = `${employeeName.replace(/\s+/g, '_')}_${Date.now()}.jpg`;

            try {
                // 1. Upload raw image to Supabase Storage Bucket
                const { data, error } = await supabaseClient
                    .storage
                    .from('employee-snaps')
                    .upload(fileName, blob, { contentType: 'image/jpeg' });

                if (error) throw error;

                // 2. Retrieve public URL link for the uploaded photo
                const { data: publicUrlData } = supabaseClient
                    .storage
                    .from('employee-snaps')
                    .getPublicUrl(fileName);

                resolve(publicUrlData.publicUrl);
            } catch (err) {
                console.error("Photo upload failed:", err.message);
                resolve(null);
            }
        }, 'image/jpeg');
    });
}

// 1. Time In Button Action
document.getElementById('btn-timein')?.addEventListener('click', async () => {
    const timeDisplay = document.getElementById('time-display')?.textContent;
    const currentLoc = locationDisplay?.textContent;
    
    const nameInput = document.getElementById('employeeName');
    const employeeName = nameInput ? nameInput.value.trim() : '';

    if (!employeeName) {
        alert("Please enter your name before timing in!");
        return;
    }

    if (!isCameraActive) {
        alert("Security Violation: You must enable and open your webcam to log your attendance!");
        return;
    }

    // Show loading indicator since image upload takes a second
    const originalText = document.getElementById('btn-timein').textContent;
    document.getElementById('btn-timein').textContent = "Processing... Please wait.";
    document.getElementById('btn-timein').disabled = true;

    // Trigger photo capture and upload
    const photoUrl = await captureAndUploadPhoto(employeeName);

    if (!photoUrl) {
        alert("Security Error: Image capture failed. Please try again.");
        document.getElementById('btn-timein').textContent = originalText;
        document.getElementById('btn-timein').disabled = false;
        return;
    }

    try {
        const { data, error } = await supabaseClient
            .from('attendance') 
            .insert([
                {
                    name: employeeName, 
                    type: 'Time In',
                    time: timeDisplay,
                    location: currentLoc,
                    photo_url: photoUrl // 🔗 Save image link into database table row
                }
            ]);

        if (error) throw error;
        alert("Time In and Photo logged successfully!");
        if (nameInput) nameInput.value = ''; 
    } catch (err) {
        console.error("Error logging Time In:", err.message);
        alert(`Failed to save: ${err.message}`);
    } finally {
        document.getElementById('btn-timein').textContent = originalText;
        document.getElementById('btn-timein').disabled = false;
    }
});

// 2. Time Out Button Action
document.getElementById('btn-timeout')?.addEventListener('click', async () => {
    const timeDisplay = document.getElementById('time-display')?.textContent;
    const currentLoc = locationDisplay?.textContent;
    
    const nameInput = document.getElementById('employeeName');
    const employeeName = nameInput ? nameInput.value.trim() : '';

    if (!employeeName) {
        alert("Please enter your name before timing out!");
        return;
    }

    if (!isCameraActive) {
        alert("Security Violation: You must enable and open your webcam to log your attendance!");
        return;
    }

    const originalText = document.getElementById('btn-timeout').textContent;
    document.getElementById('btn-timeout').textContent = "Processing... Please wait.";
    document.getElementById('btn-timeout').disabled = true;

    //  Trigger photo capture and upload
    const photoUrl = await captureAndUploadPhoto(employeeName);

    if (!photoUrl) {
        alert("Security Error: Image capture failed. Please try again.");
        document.getElementById('btn-timeout').textContent = originalText;
        document.getElementById('btn-timeout').disabled = false;
        return;
    }

    try {
        const { data, error } = await supabaseClient
            .from('attendance') 
            .insert([
                {
                    name: employeeName, 
                    type: 'Time Out',
                    time: timeDisplay,
                    location: currentLoc,
                    photo_url: photoUrl // 🔗 Save image link into database table row
                }
            ]);

        if (error) throw error;
        alert("Time Out and Photo logged successfully!");
        if (nameInput) nameInput.value = ''; 
    } catch (err) {
        console.error("Error logging Time Out:", err.message);
        alert(`Failed to save: ${err.message}`);
    } finally {
        document.getElementById('btn-timeout').textContent = originalText;
        document.getElementById('btn-timeout').disabled = false;
    }
});


// ---  APP INITIALIZATION ---
startVideo();
initLocation();