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

void PresentEmptyLayerHint(
    PixelSpace&  Surface,
    Rectangle2D  LogicalCanvas,
    std::string_view         HintText,
    ColorRgba    Accent)
{
    if (LogicalCanvas.Width < 120.0f || LogicalCanvas.Height < 90.0f || HintText.empty())
    {
        return;
    }
    const float TextW = Surface.MeasureTextWidth(12.0f, HintText.data(), HintText.data() + HintText.size());
    const float PillW = std::min(LogicalCanvas.Width - 32.0f, TextW + 44.0f);
    const float PillH = 56.0f;
    const Rectangle2D Pill {
        LogicalCanvas.Center().X - PillW * 0.5f,
        LogicalCanvas.Center().Y - PillH * 0.5f,
        PillW,
        PillH,
    };
    Surface.FillRectangle(Pill, ColorRgba{ 18u, 21u, 27u, 238u }, 10.0f);
    Surface.StrokeRectangle(Pill, Accent.WithAlpha(150u), 10.0f, 1.0f);
    Surface.FillRectangle(
        Rectangle2D{ Pill.X + 12.0f, Pill.Y + 16.0f, 4.0f, 24.0f }, Accent, 2.0f);
    const std::string Caption(HintText);
    Surface.TextCentered(
        Rectangle2D{ Pill.X + 22.0f, Pill.Y + 8.0f, Pill.Width - 28.0f, 40.0f },
        11.5f,
        ColorRgba{ 226u, 231u, 240u, 255u },
        Caption.c_str());
}

void PresentCanvasHudPill(
    PixelSpace&  Surface,
    Rectangle2D  LogicalCanvas,
    std::string_view         Title,
    std::string_view         Detail,
    ColorRgba    Accent)
{
    if (LogicalCanvas.Width < 180.0f || LogicalCanvas.Height < 90.0f)
    {
        return;
    }
    const std::string TitleText(Title);
    const std::string DetailText(Detail);
    const float W1 = Surface.MeasureTextWidth(11.5f, TitleText.c_str());
    const float W2 = DetailText.empty() ? 0.0f : Surface.MeasureTextWidth(10.5f, DetailText.c_str());
    const float PillW = std::min(LogicalCanvas.Width - 24.0f, W1 + W2 + (DetailText.empty() ? 30.0f : 44.0f));
    const Rectangle2D Pill { LogicalCanvas.X + 12.0f, LogicalCanvas.Bottom() - 36.0f, PillW, 24.0f };
    Surface.FillRectangle(Pill, ColorRgba{ 16u, 19u, 25u, 226u }, 12.0f);
    Surface.StrokeRectangle(Pill, Accent.WithAlpha(110u), 12.0f, 1.0f);
    Surface.FillCircle(Point2D{ Pill.X + 12.0f, Pill.Center().Y }, 3.5f, Accent);
    Surface.Text(
        Point2D{ Pill.X + 21.0f, Pill.Y + 6.0f },
        11.0f,
        ColorRgba{ 236u, 240u, 246u, 255u },
        TitleText.c_str());
    if (!DetailText.empty())
    {
        Surface.TextRightAligned(
            Rectangle2D{ Pill.X + 24.0f + W1, Pill.Y + 6.5f, Pill.Width - W1 - 34.0f, 18.0f },
            10.0f,
            ColorRgba{ 162u, 171u, 186u, 255u },
            DetailText.c_str());
    }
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
