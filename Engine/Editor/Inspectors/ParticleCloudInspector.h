/*============================================================================================================================================
                                                        PARTICLECLOUDINSPECTOR.H
============================================================================================================================================*/
// 🧩 Standalone Inspector card for Multi-Cloud GPU Particles, Gated Spatial Hash & Conflict-Colored XPBD

#pragma once

#include "Engine/Components/Controls/InspectorSectionPrimitives.h"
#include "Engine/Editor/Inspectors/InspectorInstanceRegister.h"

namespace Frontier
{

class ParticleCloudInspector
{
public:
    ParticleCloudInspector() noexcept = default;
    [[nodiscard]] static const char* QuerySubtitle() noexcept { return "Particle Cloud \xC2\xB7 GPU / XPBD solver"; }

    [[nodiscard]] float Construct(
        PixelSpace& Surface, float LeftX, float TopY, float InnerWidth,
        OutlinerRecordEntry& Entry, ParticleCloudInstanceData& Instance,
        const PaneInputReading& Input, bool& OutMutated, bool& OutPageSwitched);

    void SetActivePage(uint32_t PageIndex) noexcept { ActivePage = PageIndex; }

private:
    uint32_t ActivePage   = 0u;
    uint32_t ActiveDragId = 0u;
};

} // namespace Frontier
