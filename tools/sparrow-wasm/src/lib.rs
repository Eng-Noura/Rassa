use jagua_rs::io::import::Importer;
use rand::{SeedableRng, rngs::Xoshiro256PlusPlus};
use sparrow::EPOCH;
use sparrow::config::DEFAULT_SPARROW_CONFIG;
use sparrow::optimizer::optimize;
use sparrow::util::listener::DummySolListener;
use sparrow::util::terminator::BasicTerminator;
use std::time::Duration;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn solve(input: &str, explore_s: f32, compress_s: f32, seed: u32) -> Result<String, String> {
    let mut config = DEFAULT_SPARROW_CONFIG;
    config.expl_cfg.time_limit = Duration::from_secs_f32(explore_s);
    config.cmpr_cfg.time_limit = Duration::from_secs_f32(compress_s);
    let ext = serde_json::from_str(input).map_err(|e| e.to_string())?;
    // the separation is read from the instance ("min_item_separation"), which replaces anything set on the importer
    let importer = Importer::new(config.cde_config, config.poly_simpl_tolerance, config.narrow_concavity_cutoff_ratio);
    let instance = jagua_rs::probs::spp::io::import_instance(&importer, &ext).map_err(|e| e.to_string())?;
    let sol = optimize(instance, Xoshiro256PlusPlus::seed_from_u64(seed as u64), &mut DummySolListener,
        &mut BasicTerminator::new(), &config.expl_cfg, &config.cmpr_cfg, None).map_err(|e| e.to_string())?;
    serde_json::to_string(&jagua_rs::probs::spp::io::export(&sol, *EPOCH)).map_err(|e| e.to_string())
}
