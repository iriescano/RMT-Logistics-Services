
drop function if exists log_attendance(uuid, text, text, text, float8, float8, text, text, float8, boolean);
drop function if exists log_attendance(uuid, text, text, text, float8, float8, text, text, float8);
drop function if exists check_geofence_for_employee(uuid, float8, float8);
drop function if exists check_geofence(float8, float8);

-- Uncomment if you want to fully remove the old employees/hubs tables:
-- drop table if exists employees cascade;
-- drop table if exists hubs cascade;

-- =====================================================================
-- 1. PREMISE TABLE (single company location used for geofencing)
-- =====================================================================
create table if not exists premise (
    id int primary key default 1,
    name text not null,
    lat float8 not null,
    lng float8 not null,
    radius_m float8 not null default 100
);

-- Seed / update your premise here. Replace lat/lng with your real office
-- coordinates (use Google Maps: right-click the exact spot -> copy coords).
insert into premise (id, name, lat, lng, radius_m) values
    (1, 'RMT Logistics Services - Main Office', 14.6760, 121.0437, 100)
on conflict (id) do update
set name = excluded.name, lat = excluded.lat, lng = excluded.lng, radius_m = excluded.radius_m;

-- =====================================================================
-- 2. ATTENDANCE TABLE
-- =====================================================================
create table if not exists attendance (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    type text not null check (type in ('Time In', 'Time Out')),
    "time" text,              -- 12-hour AM/PM string, e.g. "08:03:21 AM"
    location_name text,       -- precise place name from Mapbox Geocoding
    lat float8,
    lng float8,
    distance_m float8,
    inside_geofence boolean,
    photo_url text,
    created_at timestamptz default now()
);

-- =====================================================================
-- 3. RPC: HAVERSINE DISTANCE (meters)
-- =====================================================================
create or replace function haversine_distance(lat1 float8, lng1 float8, lat2 float8, lng2 float8)
returns float8 as $$
declare
    r float8 := 6371000;
    phi1 float8 := radians(lat1);
    phi2 float8 := radians(lat2);
    dphi float8 := radians(lat2 - lat1);
    dlambda float8 := radians(lng2 - lng1);
    a float8;
begin
    a := sin(dphi/2)^2 + cos(phi1) * cos(phi2) * sin(dlambda/2)^2;
    return r * 2 * atan2(sqrt(a), sqrt(1-a));
end;
$$ language plpgsql immutable;

-- =====================================================================
-- 4. RPC: CHECK GEOFENCE AGAINST THE COMPANY PREMISE
-- Used by the client for live display, and re-checked server-side
-- inside log_attendance so it can't be bypassed.
-- =====================================================================
create or replace function check_geofence(p_lat float8, p_lng float8)
returns table(inside boolean, distance_m float8, radius_m float8, premise_name text) as $$
declare
    p premise%rowtype;
    d float8;
begin
    select * into p from premise where id = 1;
    d := haversine_distance(p_lat, p_lng, p.lat, p.lng);
    return query select (d <= p.radius_m), d, p.radius_m, p.name;
end;
$$ language plpgsql stable;

-- =====================================================================
-- 5. RPC: LOG ATTENDANCE (Time In / Time Out)
-- Geofence against the premise is enforced for BOTH Time In and Time
-- Out - the employee must be physically at the same registered premise
-- for either action to succeed.
-- =====================================================================
create or replace function log_attendance(
    p_name text,
    p_type text,
    p_time text,
    p_lat float8,
    p_lng float8,
    p_location_name text,
    p_photo_url text
)
returns table(
    success boolean,
    message text,
    inside_geofence boolean,
    distance_m float8
) as $$
declare
    geo record;
begin
    select * into geo from check_geofence(p_lat, p_lng);

    if not geo.inside then
        return query select
            false,
            format('You are %.0f m away from %s (allowed: %.0f m).', geo.distance_m, geo.premise_name, geo.radius_m),
            false,
            geo.distance_m;
        return;
    end if;

    insert into attendance (name, type, "time", location_name, lat, lng, distance_m, inside_geofence, photo_url)
    values (p_name, p_type, p_time, p_location_name, p_lat, p_lng, geo.distance_m, geo.inside, p_photo_url);

    return query select true, format('%s logged successfully.', p_type), geo.inside, geo.distance_m;
end;
$$ language plpgsql security definer;

-- =====================================================================
-- 6. STORAGE BUCKET (create in Supabase dashboard, set to public)
-- 'attendance-photos' -> Time In / Time Out snapshots
-- =====================================================================

-- =====================================================================
-- 7. RLS
-- =====================================================================
alter table premise enable row level security;
alter table attendance enable row level security;

create policy "allow read premise" on premise for select using (true);
create policy "allow read attendance" on attendance for select using (true);
-- inserts go through log_attendance (security definer)
