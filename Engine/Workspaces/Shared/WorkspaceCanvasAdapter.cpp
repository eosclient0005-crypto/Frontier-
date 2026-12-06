/*============================================================================================================================================
                                                     WORKSPACECANVASADAPTER.CPP
============================================================================================================================================*/

#include "Engine/Workspaces/Shared/WorkspaceCanvasAdapter.h"
#include "Engine/Components/Overlays/ToolShelf.h"
#include "Engine/Components/Overlays/ToolDeckRepository.h"
#include "Engine/Components/Overlays/ToolCluster.h"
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
}


namespace
{

[[nodiscard]] bool ResolveSplitPaneTool(
    std::string_view WorkspaceKey, const SplitPaneToolEntry& Entry,
    const ToolDeckWorkspaceEntry*& OutWs, uint32_t& OutG, uint32_t& OutT) noexcept
{
    OutWs = ToolDeckRepository::FindWorkspace(WorkspaceKey);
    if (OutWs == nullptr) return false;
    for (uint32_t G = 0u; G < OutWs->Groups.size(); ++G)
    {
        if (std::string_view(OutWs->Groups[G].Key) != Entry.GroupKey) continue;
        const auto& Tools = OutWs->Groups[G].Tools;
        for (uint32_t T = 0u; T < Tools.size(); ++T)
        {
            if (std::string_view(Tools[T].Key) == Entry.ToolKey)
            {
                OutG = G;
                OutT = T;
                return true;
            }
        }
        return false;
    }
    return false;
}

} // namespace

void PresentSplitPaneHeader(
    PixelSpace&                       Surface,
    const WorkspaceCanvasHostContext& Host,
    const WorkspaceCanvasAdapter&     Adapter,
    Rectangle2D                       HeaderBounds,
    const SplitPaneHeaderSpec&        Spec,
    Point2D                           LogicalCursor,
    SplitPaneHeaderLayout&            OutLayout)
{
    OutLayout.HeaderBounds   = HeaderBounds;
    OutLayout.RightReservePx = Spec.RightReservePx;
    OutLayout.Tools.clear();
    OutLayout.ToolRects.clear();
    if (HeaderBounds.Width < 60.0f || HeaderBounds.Height < 24.0f)
    {
        return;
    }

    Surface.FillRectangle(HeaderBounds, ColorRgba{ 19u, 22u, 28u, 252u }, 0.0f);
    Surface.StrokeLine(
        { HeaderBounds.X, HeaderBounds.Bottom() }, { HeaderBounds.Right(), HeaderBounds.Bottom() },
        ColorRgba{ 255u, 255u, 255u, 18u }, 1.0f);

    float X = HeaderBounds.X + 9.0f;
    const float MidY = HeaderBounds.Y + HeaderBounds.Height * 0.5f;
    if (!Spec.IconSymbol.empty())
    {
        ToolDeckRepository::ConstructSymbol(Surface, Spec.IconSymbol, { X, MidY - 7.0f }, 14.0f, Spec.Accent, 1.8f);
        X += 19.0f;
    }
    const float TitleW = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::SemiBold, 10.5f, Spec.Title);
    WorkspaceAppearance::ConstructWeightedText(
        Surface, FontWeightClass::SemiBold, { X, MidY - 6.5f }, 10.5f, ColorRgba{ 232u, 236u, 244u, 255u }, Spec.Title);
    X += TitleW + 10.0f;

    const ToolDeckWorkspaceMemory* Memory =
        (Host.SharedToolDeck != nullptr) ? &Host.SharedToolDeck->InspectMemory(Spec.WorkspaceKey) : nullptr;

    constexpr float BtnSize = 24.0f;
    constexpr float BtnGap  = 3.0f;
    const float MaxRight = HeaderBounds.Right() - Spec.RightReservePx - 6.0f;
    for (std::size_t I = 0u; I < Spec.Tools.size(); ++I)
    {
        const SplitPaneToolEntry& E = Spec.Tools[I];
        const ToolDeckWorkspaceEntry* Ws = nullptr;
        uint32_t G = 0u, T = 0u;
        if (!ResolveSplitPaneTool(Spec.WorkspaceKey, E, Ws, G, T)) continue;
        const ToolDeckToolEntry& Tool = Ws->Groups[G].Tools[T];

        if (X > HeaderBounds.X + TitleW + 30.0f && I > 0u)
        {
            // Thin section separator whenever the repository group changes.
            const SplitPaneToolEntry& Prev = Spec.Tools[I - 1u];
            if (std::string_view(Prev.GroupKey) != E.GroupKey)
            {
                if (X + 4.0f + BtnSize > MaxRight) break;
                Surface.StrokeLine({ X + 1.0f, MidY - 8.0f }, { X + 1.0f, MidY + 8.0f }, ColorRgba{ 255u, 255u, 255u, 20u }, 1.0f);
                X += 4.0f;
            }
        }
        if (X + BtnSize > MaxRight) break;

        ToolDeckDirective Dir { Ws, &Ws->Groups[G], &Tool, false };
        const bool Supported = Adapter.VerifyToolDeckSupport(Dir);
        const bool Lit = (Memory != nullptr && ToolCluster::QueryToolLit(*Ws, G, T, *Memory)) ||
                         (Memory == nullptr && Tool.Mode == ToolDeckToolMode::Toggle && Tool.DefaultOn);
        const Rectangle2D R { X, MidY - BtnSize * 0.5f, BtnSize, BtnSize };
        const bool Hovered = Supported && R.Contains(LogicalCursor);

        Surface.FillRectangle(
            R, Lit ? ColorRgba{ 38u, 78u, 122u, 245u } : (Hovered ? ColorRgba{ 36u, 40u, 48u, 245u } : ColorRgba{ 24u, 27u, 33u, 230u }), 6.0f);
        if (Lit || Hovered)
        {
            Surface.StrokeRectangle(R, Lit ? Spec.Accent.WithAlpha(220u) : ColorRgba{ 255u, 255u, 255u, 36u }, 6.0f, 1.0f);
        }
        const ColorRgba Ink = !Supported ? ColorRgba{ 92u, 96u, 104u, 140u }
            : (Lit ? ColorRgba{ 240u, 248u, 255u, 255u } : ColorRgba{ 182u, 188u, 198u, 255u });
        ToolDeckRepository::ConstructSymbol(Surface, Tool.Symbol, { R.X + 5.0f, R.Y + 5.0f }, 14.0f, Ink, 1.7f);

        OutLayout.Tools.push_back(E);
        OutLayout.ToolRects.push_back(R);
        X += BtnSize + BtnGap;
    }
}

bool HandleSplitPaneHeaderPointer(
    const CanvasPointerSample&   Sample,
    WorkspaceCanvasAdapter&      Adapter,
    const SplitPaneHeaderLayout& Layout,
    std::string_view             WorkspaceKey)
{
    if (Layout.HeaderBounds.Width < 4.0f || !Layout.HeaderBounds.Contains(Sample.LogicalCursor))
    {
        return false;
    }
    if (!Sample.PrimaryPressed)
    {
        // Consume hover/drag/release over the header so canvas strokes never leak under a pane header.
        return true;
    }
    for (std::size_t I = 0u; I < Layout.ToolRects.size() && I < Layout.Tools.size(); ++I)
    {
        if (!Layout.ToolRects[I].Contains(Sample.LogicalCursor)) continue;
        const ToolDeckWorkspaceEntry* Ws = nullptr;
        uint32_t G = 0u, T = 0u;
        if (!ResolveSplitPaneTool(WorkspaceKey, Layout.Tools[I], Ws, G, T)) return true;
        const ToolDeckToolEntry& Tool = Ws->Groups[G].Tools[T];
        bool ToggleOn = true;
        if (Tool.Mode == ToolDeckToolMode::Toggle && Adapter.InspectHostContext().SharedToolDeck != nullptr)
        {
            const auto& Mem = Adapter.InspectHostContext().SharedToolDeck->InspectMemory(WorkspaceKey);
            ToggleOn = !ToolCluster::QueryToolLit(*Ws, G, T, Mem);
        }
        ToolDeckDirective Dir { Ws, &Ws->Groups[G], &Tool, ToggleOn };
        if (Adapter.VerifyToolDeckSupport(Dir))
        {
            Adapter.ExecuteToolDeckDirective(Dir);
            if (ToolShelf* Deck = Adapter.InspectHostContext().SharedToolDeck; Deck != nullptr)
            {
                if (Tool.Mode == ToolDeckToolMode::Tool)   Deck->SelectActiveTool(Layout.Tools[I].GroupKey, Layout.Tools[I].ToolKey);
                if (Tool.Mode == ToolDeckToolMode::Toggle) Deck->AssignToolToggle(Layout.Tools[I].GroupKey, Layout.Tools[I].ToolKey, ToggleOn);
            }
        }
        return true;
    }
    return true;
}

} // namespace Frontier::Workspaces::Shared
