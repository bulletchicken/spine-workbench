//! Small maps at the network heads' own resolution. Each cell is registered
//! on the original film. The UI can show these without resampling the input
//! again or retaining any model tensors after the reading.

use crate::intake::as_shown;
use crate::side::intake::Mapping;
use crate::spine_net::{MAP_HEIGHT, MAP_WIDTH};
use darkroom::grey_image::Placement;
use shapes::auto_pass::Stage;
use shapes::film::FilmKind;
use shapes::pixels::Px;
use shapes::watch_frames::{MapKind, PreviewTile, TileEncoding, WatchFrame};

fn tile(data: Vec<u8>, width: usize, point: impl Fn(f64, f64) -> Px) -> PreviewTile {
    let origin = point(0., 0.);
    let step = |p: Px| Px([p.0[0] - origin.0[0], p.0[1] - origin.0[1]]);
    PreviewTile {
        width: width as u32,
        height: (data.len() / width) as u32,
        origin,
        step_across: step(point(1., 0.)),
        step_down: step(point(0., 1.)),
        encoding: TileEncoding::Unit,
        data,
    }
}

pub(super) fn front(
    scores: &[f32],
    placement: Placement,
    bounds: [i64; 4],
    [step, steps]: [u32; 2],
) -> WatchFrame {
    debug_assert_eq!(scores.len(), MAP_HEIGHT * MAP_WIDTH);
    let [left, top, right, bottom] = bounds.map(|v| v as f64);
    let data = scores.iter().map(|s| (255.0 * s).round() as u8).collect();
    WatchFrame::Evidence {
        film: FilmKind::Front,
        stage: Stage::Evidence,
        map: MapKind::ModelResponse,
        step,
        steps,
        is_final: true,
        scale_mm: None,
        tile: tile(data, MAP_WIDTH, |x, y| {
            as_shown::to_film_pixels(
                placement,
                [
                    left + (x + 0.5) * (right - left) / MAP_WIDTH as f64,
                    top + (y + 0.5) * (bottom - top) / MAP_HEIGHT as f64,
                ],
            )
        }),
    }
}

pub(crate) fn side(data: Vec<u8>, width: usize, mapping: Mapping) -> WatchFrame {
    WatchFrame::Evidence {
        film: FilmKind::Side,
        stage: Stage::Chain,
        map: MapKind::ModelResponse,
        step: 1,
        steps: 1,
        is_final: true,
        scale_mm: None,
        // Same stride and half-pixel convention as side::decode::channel.
        tile: tile(data, width, |x, y| {
            Px(mapping.to_film([(x + 0.5) * 4.0 - 0.5, (y + 0.5) * 4.0 - 0.5]))
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use shapes::film_geometry::ImageRight;

    #[test]
    fn crop_uses_full_film_coordinates_and_the_actual_scores() {
        let mut scores = vec![0.; MAP_WIDTH * MAP_HEIGHT];
        scores[MAP_WIDTH + 4] = 0.5;
        let WatchFrame::Evidence { tile, .. } =
            front(&scores, Placement::FILM, [50, 75, 434, 843], [2, 2])
        else {
            panic!()
        };
        assert_eq!(tile.origin, Px([51.5, 76.5]));
        assert_eq!(tile.step_across, Px([4., 0.]));
        assert_eq!(tile.step_down, Px([0., 4.]));
        assert_eq!(tile.data[MAP_WIDTH + 4], 128);
    }

    #[test]
    fn side_grid_goes_back_through_padding_facing_and_turns() {
        for turns in 0..4 {
            for facing in [ImageRight::Anterior, ImageRight::Posterior] {
                let mapping = Mapping::new(211, 579, turns, facing).unwrap();
                let WatchFrame::Evidence { tile, .. } = side(vec![0; 96 * 128], 96, mapping) else {
                    panic!()
                };
                let at = std::array::from_fn(|i| {
                    tile.origin.0[i] + 77.0 * tile.step_across.0[i] + 98.0 * tile.step_down.0[i]
                });
                let [x, y] = mapping.to_model(at);
                assert!((x - 309.5).abs() < 1e-8 && (y - 393.5).abs() < 1e-8);
            }
        }
    }
}
