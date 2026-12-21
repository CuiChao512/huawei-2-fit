//! Coordinate-system conversion for Huawei Health track points.
//!
//! Huawei's privacy-center exports default to GCJ-02 coordinates. FIT
//! consumers and most mapping platforms expect WGS-84. The standard public
//! GCJ-02 transform is intentionally non-linear, so the inverse is solved
//! iteratively instead of applying a fixed offset.

const A: f64 = 6_378_245.0;
const EE: f64 = 0.006_693_421_622_965_943;

pub(crate) fn is_in_china(lat: f64, lon: f64) -> bool {
    (73.66..=135.05).contains(&lon) && (3.86..=53.55).contains(&lat)
}

pub(crate) fn wgs84_to_gcj02(lat: f64, lon: f64) -> (f64, f64) {
    if !lat.is_finite() || !lon.is_finite() || !is_in_china(lat, lon) {
        return (lat, lon);
    }
    let x = lon - 105.0;
    let y = lat - 35.0;

    let mut dlat = transform_lat(x, y);
    let mut dlon = transform_lon(x, y);

    let radlat = lat.to_radians();
    let mut magic = radlat.sin();
    magic = 1.0 - EE * magic * magic;
    let sqrt_magic = magic.sqrt();

    dlat = dlat * 180.0 / ((A * (1.0 - EE)) / (magic * sqrt_magic) * std::f64::consts::PI);
    dlon = dlon * 180.0 / (A / sqrt_magic * radlat.cos() * std::f64::consts::PI);

    (lat + dlat, lon + dlon)
}

pub(crate) fn gcj02_to_wgs84(lat: f64, lon: f64) -> (f64, f64) {
    if !lat.is_finite() || !lon.is_finite() || !is_in_china(lat, lon) {
        return (lat, lon);
    }
    let mut wgs_lat = lat;
    let mut wgs_lon = lon;
    for _ in 0..16 {
        let (gcj_lat, gcj_lon) = wgs84_to_gcj02(wgs_lat, wgs_lon);
        let delta_lat = gcj_lat - lat;
        let delta_lon = gcj_lon - lon;
        wgs_lat -= delta_lat;
        wgs_lon -= delta_lon;
        if delta_lat.abs() < 1e-10 && delta_lon.abs() < 1e-10 {
            break;
        }
    }
    (wgs_lat, wgs_lon)
}

fn transform_lat(x: f64, y: f64) -> f64 {
    let mut result = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * x.abs().sqrt();
    result += (20.0 * (6.0 * x * std::f64::consts::PI).sin()
        + 20.0 * (2.0 * x * std::f64::consts::PI).sin())
        * 2.0
        / 3.0;
    result += (20.0 * (y * std::f64::consts::PI).sin()
        + 40.0 * (y / 3.0 * std::f64::consts::PI).sin())
        * 2.0
        / 3.0;
    result += (160.0 * (y / 12.0 * std::f64::consts::PI).sin()
        + 320.0 * (y * std::f64::consts::PI / 30.0).sin())
        * 2.0
        / 3.0;
    result
}

fn transform_lon(x: f64, y: f64) -> f64 {
    let mut result = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * x.abs().sqrt();
    result += (20.0 * (6.0 * x * std::f64::consts::PI).sin()
        + 20.0 * (2.0 * x * std::f64::consts::PI).sin())
        * 2.0
        / 3.0;
    result += (20.0 * (x * std::f64::consts::PI).sin()
        + 40.0 * (x / 3.0 * std::f64::consts::PI).sin())
        * 2.0
        / 3.0;
    result += (150.0 * (x / 12.0 * std::f64::consts::PI).sin()
        + 300.0 * (x / 30.0 * std::f64::consts::PI).sin())
        * 2.0
        / 3.0;
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn assert_close(actual: f64, expected: f64) {
        assert!(
            (actual - expected).abs() < 1e-5,
            "expected {expected}, got {actual}"
        );
    }

    #[test]
    fn converts_a_known_gcj02_point_to_wgs84() {
        let (lat, lon) = gcj02_to_wgs84(39.993680, 116.204487);
        assert_close(lat, 39.9924158207);
        assert_close(lon, 116.1983708587);
    }

    #[test]
    fn round_trips_wgs84_through_gcj02() {
        let original = (31.2304, 121.4737);
        let gcj = wgs84_to_gcj02(original.0, original.1);
        let restored = gcj02_to_wgs84(gcj.0, gcj.1);
        assert!((restored.0 - original.0).abs() < 1e-8);
        assert!((restored.1 - original.1).abs() < 1e-8);
    }

    #[test]
    fn leaves_points_outside_china_unchanged() {
        let point = (51.5074, -0.1278);
        assert_eq!(gcj02_to_wgs84(point.0, point.1), point);
        assert_eq!(wgs84_to_gcj02(point.0, point.1), point);
    }
}
