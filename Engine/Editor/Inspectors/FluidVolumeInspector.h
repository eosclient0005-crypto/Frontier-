/*============================================================================================================================================
                                                          FLUIDVOLUMEINSPECTOR.H
============================================================================================================================================*/
// 🧩 Standalone Inspector card for World-Space Toroidal & Fixed/Infinite Fluid Simulation Volumes (+Z Up RHR)

#pragma once

#include "Engine/Components/Controls/InspectorSectionPrimitives.h"
#include "Engine/Editor/Inspectors/InspectorInstanceRegister.h"

namespace Frontier
{

class FluidVolumeInspector
{
public:
    FluidVolumeInspector() noexcept = default;
    [[nodiscard]] static const char* QuerySubtitle() noexcept { return "Fluid Volume \xC2\xB7 toroidal & eulerian"; }

    [[nodiscard]] float Construct(
        PixelSpace& Surface, float LeftX, float TopY, float InnerWidth,
        OutlinerRecordEntry& Entry, FluidVolumeInstanceData& Instance,
        const PaneInputReading& Input, bool& OutMutated, bool& OutPageSwitched);

    void SetActivePage(uint32_t PageIndex) noexcept { ActivePage = PageIndex; }

private:
    uint32_t ActivePage   = 0u;
    uint32_t ActiveDragId = 0u;
};

} // namespace Frontier
