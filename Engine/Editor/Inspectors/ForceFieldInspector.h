/*============================================================================================================================================
                                                          FORCEFIELDINSPECTOR.H
============================================================================================================================================*/
// 🧩 Standalone Inspector card for global ForceFields (Physics, Deformables, Fluid, Particles, Atmosphere, Foliage, Acoustics)

#pragma once

#include "Engine/Components/Controls/InspectorSectionPrimitives.h"
#include "Engine/Editor/Inspectors/InspectorInstanceRegister.h"

namespace Frontier
{

class ForceFieldInspector
{
public:
    ForceFieldInspector() noexcept = default;
    [[nodiscard]] static const char* QuerySubtitle() noexcept { return "Force Field \xC2\xB7 global simulation field"; }

    [[nodiscard]] float Construct(
        PixelSpace& Surface, float LeftX, float TopY, float InnerWidth,
        OutlinerRecordEntry& Entry, ForceFieldInstanceData& Instance,
        const PaneInputReading& Input, bool& OutMutated, bool& OutPageSwitched);

    void SetActivePage(uint32_t PageIndex) noexcept { ActivePage = PageIndex; }

private:
    uint32_t ActivePage   = 0u;
    uint32_t ActiveDragId = 0u;
};

} // namespace Frontier
