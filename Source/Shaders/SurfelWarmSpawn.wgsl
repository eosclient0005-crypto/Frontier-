/*====================================================================================================================================
                                                        SURFELWARMSPAWN.WGSL
====================================================================================================================================*/
// Nanite Surfel Subdivision & Coarsening GPU Warm-Inheritance Pass (@workgroup_size(64)).
// Expects CommonMathBvh4.wgsl prepended (provides FrameUniforms at @binding(0)).
//
// Two-phase deferred slot quarantine on the CPU guarantees {all dstSlots} and {all srcSlots} are 100% disjoint:
//   - Subdividing Parent -> Child : inherits converged parent/ancestor SH1 + outgoing radiosity so children spawn warm with 0 pop!
//   - Coarsening Children -> Parent: averages up to 3 active child SH1 states so zooming out retains full multi-bounce lighting!
//   - Cold Root Spawn (0xffffffff): initializes cleanly to 0 for immediate multi-bounce warmup.

@group(0) @binding(4) var<storage, read> sSpawnCommands : array<vec4u>;
@group(0) @binding(5) var<storage, read_write> sSurfelIrrA : array<vec4f>;
@group(0) @binding(6) var<storage, read_write> sSurfelIrrB : array<vec4f>;

@compute @workgroup_size(64, 1, 1)
fn csMain(@builtin(global_invocation_id) gid: vec3u) {
  let cmdIdx = gid.x;
  let cmdCount = uFrame.AdaptiveMeta.x;
  if (cmdIdx >= cmdCount) {
    return;
  }

  let cmd = sSpawnCommands[cmdIdx];
  let dstBase = cmd.x * 4u;
  let readFromB = uFrame.AdaptiveMeta.y != 0u;

  var r0 = vec4f(0.0);
  var r1 = vec4f(0.0);
  var r2 = vec4f(0.0);
  var r3 = vec4f(0.0);
  var validSrcs : f32 = 0.0;

  let srcs = array<u32, 3>(cmd.y, cmd.z, cmd.w);
  for (var k = 0u; k < 3u; k += 1u) {
    let sSlot = srcs[k];
    if (sSlot != 0xffffffffu) {
      let sb = sSlot * 4u;
      let p0 = select(sSurfelIrrA[sb + 0u], sSurfelIrrB[sb + 0u], readFromB);
      if (p0.w > 0.0) {
        r0 += p0;
        r1 += select(sSurfelIrrA[sb + 1u], sSurfelIrrB[sb + 1u], readFromB);
        r2 += select(sSurfelIrrA[sb + 2u], sSurfelIrrB[sb + 2u], readFromB);
        r3 += select(sSurfelIrrA[sb + 3u], sSurfelIrrB[sb + 3u], readFromB);
        validSrcs += 1.0;
      }
    }
  }

  if (validSrcs > 0.5) {
    let invN = 1.0 / validSrcs;
    r0 *= invN;
    r1 *= invN;
    r2 *= invN;
    r3 *= invN;
    // Start at low sample history (3.0) so SurfelRadiosityIntegrate refines local micro-crevices immediately over the next frames!
    r0.w = clamp(r0.w, 1.0, 3.0);
  }

  sSurfelIrrA[dstBase + 0u] = r0;
  sSurfelIrrA[dstBase + 1u] = r1;
  sSurfelIrrA[dstBase + 2u] = r2;
  sSurfelIrrA[dstBase + 3u] = r3;

  sSurfelIrrB[dstBase + 0u] = r0;
  sSurfelIrrB[dstBase + 1u] = r1;
  sSurfelIrrB[dstBase + 2u] = r2;
  sSurfelIrrB[dstBase + 3u] = r3;
}
