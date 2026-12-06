/*============================================================================================================================================
                                                     WORKSPACECANVASADAPTER.CPP
============================================================================================================================================*/

#include "Engine/Workspaces/Shared/WorkspaceCanvasAdapter.h"
#include "Engine/Components/Panes/OutlinerPanel.h"
#include "Engine/Components/Panes/WorkspaceAppearance.h"

#include <algorithm>
#include <cmath>

namespace Frontier::Workspaces::Shared
{

bool ProjectLocalPointToCanvas(
    const GeometricRaster::PerspectiveCameraBasis& Camera,
    const GeometricRaster::RigidClusterInstance&   Instance,
    Mathematics::Axis3D                            LocalPoint,
    Rectangle2D                        LogicalCanvas,
    Point2D&                           OutLogicalPoint,
    float&                                         OutViewDepthMeters) noexcept
{
    using GeometricRaster::ProjectShowcaseWorldPoint;
    const float ScaleX = Instance.UniformScale * Instance.NonUniformScale.X;
    const float ScaleY = Instance.UniformScale * Instance.NonUniformScale.Y;
    const float ScaleZ = Instance.UniformScale * Instance.NonUniformScale.Z;
    const Mathematics::Axis3D Scaled { LocalPoint.X * ScaleX, LocalPoint.Y * ScaleY, LocalPoint.Z * ScaleZ };
    const Mathematics::Axis3D Rotated = Mathematics::RotateVectorByEulerZyxDegrees(
        Scaled, { Instance.RotationXDegrees, Instance.RotationYDegrees, Instance.RotationZDegrees });
    const Mathematics::Axis3D World = Instance.WorldTranslation + Rotated;

    float U = 0.0f;
    float V = 0.0f;
    if (!ProjectShowcaseWorldPoint(Camera, World, U, V, OutViewDepthMeters))
    {
        return false;
    }

    const float SourceAspect = static_cast<float>(std::max(1u, Camera.ViewportWidthPx)) /
                               static_cast<float>(std::max(1u, Camera.ViewportHeightPx));
    const float TargetAspect = LogicalCanvas.Width / std::max(1.0f, LogicalCanvas.Height);
    float UvMinX = 0.0f, UvMaxX = 1.0f, UvMinY = 0.0f, UvMaxY = 1.0f;
    if (TargetAspect > SourceAspect)
    {
        const float CropH = SourceAspect / TargetAspect;
        UvMinY = 0.5f * (1.0f - CropH);
        UvMaxY = 1.0f - UvMinY;
    }
    else if (SourceAspect > TargetAspect)
    {
        const float CropW = TargetAspect / SourceAspect;
        UvMinX = 0.5f * (1.0f - CropW);
        UvMaxX = 1.0f - UvMinX;
    }
    if (U < UvMinX || U > UvMaxX || V < UvMinY || V > UvMaxY)
    {
        return false;
    }
    OutLogicalPoint = Point2D{
        LogicalCanvas.X + ((U - UvMinX) / std::max(1.0e-6f, UvMaxX - UvMinX)) * LogicalCanvas.Width,
        LogicalCanvas.Y + ((V - UvMinY) / std::max(1.0e-6f, UvMaxY - UvMinY)) * LogicalCanvas.Height,
    };
    return true;
}

void ConstructCenteredCanvasText(
    PixelSpace&       Surface,
    Rectangle2D       Bounds,
    FontWeightClass   Weight,
    float             PixelSize,
    ColorRgba         Ink,
    std::string_view  Text)
{
    const float TextW = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, Weight, PixelSize, Text);
    const float X = Bounds.X + std::max(0.0f, 0.5f * (Bounds.Width - TextW));
    const float Y = Bounds.Center().Y - PixelSize * 0.62f;
    WorkspaceAppearance::ConstructWeightedText(Surface, Weight, { X, Y }, PixelSize, Ink, Text);
}

void PresentEmptyLayerHint(
    PixelSpace&       Surface,
    Rectangle2D       LogicalCanvas,
    std::string_view  HintText,
    ColorRgba         Accent)
{
    if (LogicalCanvas.Width < 120.0f || LogicalCanvas.Height < 90.0f || HintText.empty())
    {
        return;
    }
    const std::size_t SplitAt = HintText.find(" — ");
    const std::string_view Headline = (SplitAt != std::string_view::npos) ? HintText.substr(0u, SplitAt) : HintText;
    const std::string_view Guidance = (SplitAt != std::string_view::npos) ? HintText.substr(SplitAt + 4u) : std::string_view{};
    const float W1 = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::SemiBold, 13.0f, Headline);
    const float W2 = Guidance.empty() ? 0.0f : WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 11.0f, Guidance);
    const float PillW = std::min(LogicalCanvas.Width - 32.0f, std::max({ 240.0f, W1 + 48.0f, W2 + 48.0f }));
    const float PillH = Guidance.empty() ? 50.0f : 66.0f;
    const Rectangle2D Pill {
        LogicalCanvas.Center().X - PillW * 0.5f,
        LogicalCanvas.Center().Y - PillH * 0.5f,
        PillW,
        PillH,
    };
    Surface.FillRectangle(Pill, ColorRgba{ 18u, 21u, 27u, 240u }, 10.0f);
    Surface.StrokeRectangle(Pill, Accent.WithAlpha(160u), 10.0f, 1.0f);
    Surface.FillRectangle(Rectangle2D{ Pill.X + 12.0f, Pill.Y + 14.0f, 3.5f, PillH - 28.0f }, Accent, 2.0f);
    const Rectangle2D Inner { Pill.X + 24.0f, Pill.Y, Pill.Width - 32.0f, Pill.Height };
    if (Guidance.empty())
    {
        ConstructCenteredCanvasText(Surface, Inner, FontWeightClass::SemiBold, 13.0f, ColorRgba{ 232u, 237u, 245u, 255u }, Headline);
    }
    else
    {
        ConstructCenteredCanvasText(
            Surface, Rectangle2D{ Inner.X, Inner.Y + 8.0f, Inner.Width, 26.0f },
            FontWeightClass::SemiBold, 13.0f, ColorRgba{ 236u, 240u, 248u, 255u }, Headline);
        ConstructCenteredCanvasText(
            Surface, Rectangle2D{ Inner.X, Inner.Y + 34.0f, Inner.Width, 24.0f },
            FontWeightClass::Regular, 11.0f, ColorRgba{ 168u, 178u, 194u, 255u }, Guidance);
    }
}

void PresentCanvasHudPill(
    PixelSpace&       Surface,
    Rectangle2D       LogicalCanvas,
    std::string_view  Title,
    std::string_view  Detail,
    ColorRgba         Accent)
{
    if (LogicalCanvas.Width < 180.0f || LogicalCanvas.Height < 90.0f)
    {
        return;
    }
    const float W1 = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::SemiBold, 11.5f, Title);
    const float W2 = Detail.empty() ? 0.0f : WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 10.0f, Detail);
    const float PillW = std::clamp(std::max(W1, W2) + 36.0f, 220.0f, std::max(220.0f, LogicalCanvas.Width - 24.0f));
    const float PillH = Detail.empty() ? 26.0f : 44.0f;
    // Sits above ViewportPanel's bottom-left "VULKAN 1.3 (+Z UP)" caption.
    const Rectangle2D Pill { LogicalCanvas.X + 12.0f, LogicalCanvas.Bottom() - PillH - 28.0f, PillW, PillH };
    Surface.FillRectangle(Pill, ColorRgba{ 15u, 18u, 24u, 232u }, 9.0f);
    Surface.StrokeRectangle(Pill, Accent.WithAlpha(120u), 9.0f, 1.0f);
    Surface.FillCircle(Point2D{ Pill.X + 12.0f, Pill.Y + (Detail.empty() ? PillH * 0.5f : 13.5f) }, 3.2f, Accent);
    if (Detail.empty())
    {
        WorkspaceAppearance::ConstructWeightedText(
            Surface, FontWeightClass::SemiBold, { Pill.X + 22.0f, Pill.Y + 6.5f }, 11.5f,
            ColorRgba{ 236u, 240u, 246u, 255u }, Title);
        return;
    }
    WorkspaceAppearance::ConstructWeightedText(
        Surface, FontWeightClass::SemiBold, { Pill.X + 22.0f, Pill.Y + 6.0f }, 11.5f,
        ColorRgba{ 238u, 242u, 248u, 255u }, Title);
    WorkspaceAppearance::ConstructWeightedText(
        Surface, FontWeightClass::Regular, { Pill.X + 22.0f, Pill.Y + 24.0f }, 10.0f,
        ColorRgba{ 166u, 176u, 192u, 255u }, Detail);
}

uint32_t WorkspaceCanvasAdapter::CountActiveGeometryInstances() const noexcept
{
    if (Host.Layers == nullptr || Host.Bundle == nullptr || Host.Outliner == nullptr || !Host.InstanceResolver)
    {
        return 0u;
    }
    uint32_t Count = 0u;
    for (const GeometricRaster::ShowcaseWorldAssetEntry& Obj : Host.Bundle->Objects)
    {
        if (!Obj.SlotToken.Valid() || !Host.Outliner->QueryWorkspaceRenderVisibility(Obj.SlotToken))
        {
            continue;
        }
        const World::InstanceToken Instance = Host.InstanceResolver(Obj.SlotToken);
        if (Instance.QueryValid() && Host.Layers->VerifyInstanceInActiveReading(Instance, Reading.Workspace))
        {
            ++Count;
        }
    }
    return Count;
}

void ShadingPolicyCanvasAdapter::PresentOverlay(
    PixelSpace&                        Surface,
    const GeometricRaster::PerspectiveCameraBasis& /*Camera*/,
    Rectangle2D                        LogicalCanvas)
{
    OverlayReading.BoundInstanceCount = CountActiveGeometryInstances();
    OverlayReading.EmptyReading       = QueryReadingEmpty();
    const ColorRgba Accent { 126u, 178u, 220u, 255u };
    if (OverlayReading.EmptyReading)
    {
        PresentEmptyLayerHint(Surface, LogicalCanvas, ConstructEmptyLayerHint(), Accent);
        return;
    }
    const std::string Detail =
        std::to_string(OverlayReading.BoundInstanceCount) + " active-layer instance" +
        (OverlayReading.BoundInstanceCount == 1u ? "" : "s") + " · shared selection";
    PresentCanvasHudPill(Surface, LogicalCanvas, DisplayLabel + " · Active Layer", Detail, Accent);
}

} // namespace Frontier::Workspaces::Shared
