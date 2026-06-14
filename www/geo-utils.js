
const MAPBOX_ACCESS_TOKEN = 'pk.eyJ1IjoibmFvbWl5dm9ubmUiLCJhIjoiY21xZG9xdTZjMTRiZjJxcTU4b3p6ZXY2ZCJ9.9KDAAnJrr66z4GfvgdB5xQ';


// using the Mapbox Geocoding API. Prefers a specific address/POI match.
async function reverseGeocode(lat, lng) {
    try {
        
        const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json` +
            `?access_token=${MAPBOX_ACCESS_TOKEN}&types=poi,address&limit=1`;

        const response = await fetch(url);
        const data = await response.json();

        if (data.features && data.features.length > 0) {
            return data.features[0].place_name;
        }

        
        const fallbackUrl = `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json` +
            `?access_token=${MAPBOX_ACCESS_TOKEN}&limit=1`;
        const fallbackRes = await fetch(fallbackUrl);
        const fallbackData = await fallbackRes.json();

        if (fallbackData.features && fallbackData.features.length > 0) {
            return fallbackData.features[0].place_name;
        }

        console.warn('Mapbox geocoding returned no results');
        return `Lat: ${lat.toFixed(5)}, Lng: ${lng.toFixed(5)}`;
    } catch (err) {
        console.error('Geocoding error:', err);
        return `Lat: ${lat.toFixed(5)}, Lng: ${lng.toFixed(5)}`;
    }
}

// --- 12-HOUR TIME FORMAT (AM/PM) ---
function formatTime12Hour(date = new Date()) {
    return date.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
        hour12: true
    });
}