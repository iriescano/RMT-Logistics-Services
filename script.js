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
// --- BUTTON CLICK HANDLERS ---

// 1. Time In Button Action
document.getElementById('btn-timein')?.addEventListener('click', async () => {
    const timeDisplay = document.getElementById('time-display')?.textContent;
    const currentLoc = document.getElementById('location-display')?.textContent;
    
    // Employee name
    const nameInput = document.getElementById('employeeName');
    const employeeName = nameInput ? nameInput.value.trim() : '';

    // Gate 1: Check if Name is missing
    if (!employeeName) {
        alert("Please enter your name before timing in!");
        return;
    }

    // Gate 2: Check if Camera is missing/blocked
    if (!isCameraActive) {
        alert("Security Violation: You must enable and open your webcam to log your attendance!");
        return;
    }

    alert(`Attempting Time In for ${employeeName}\nat ${timeDisplay}\nLocation: ${currentLoc}`);

    try {
        const { data, error } = await supabaseClient
            .from('attendance') 
            .insert([
                {
                    name: employeeName, 
                    type: 'Time In',
                    time: timeDisplay,
                    location: currentLoc
                }
            ]);

        if (error) throw error;
        alert("Time In logged successfully!");
        if (nameInput) nameInput.value = ''; // Clear input on success
    } catch (err) {
        console.error("Error logging Time In:", err.message);
        alert(`Failed to save: ${err.message}`);
    }
});

// 2. Time Out Button Action
document.getElementById('btn-timeout')?.addEventListener('click', async () => {
    const timeDisplay = document.getElementById('time-display')?.textContent;
    const currentLoc = document.getElementById('location-display')?.textContent;
    
    //  Grab employee name
    const nameInput = document.getElementById('employeeName');
    const employeeName = nameInput ? nameInput.value.trim() : '';

    // Gate 1: Check if Name is missing
    if (!employeeName) {
        alert("Please enter your name before timing out!");
        return;
    }

    // Gate 2: Check if Camera is missing/blocked
    if (!isCameraActive) {
        alert("Security Violation: You must enable and open your webcam to log your attendance!");
        return;
    }

    alert(`Attempting Time Out for ${employeeName}\nat ${timeDisplay}\nLocation: ${currentLoc}`);

    try {
        const { data, error } = await supabaseClient
            .from('attendance') 
            .insert([
                {
                    name: employeeName, 
                    type: 'Time Out',
                    time: timeDisplay,
                    location: currentLoc
                }
            ]);

        if (error) throw error;
        alert("Time Out logged successfully!");
        if (nameInput) nameInput.value = ''; // Clear input on success
    } catch (err) {
        console.error("Error logging Time Out:", err.message);
        alert(`Failed to save: ${err.message}`);
    }
});