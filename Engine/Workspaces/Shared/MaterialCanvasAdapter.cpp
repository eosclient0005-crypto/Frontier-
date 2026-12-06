/*============================================================================================================================================
                                                    MATERIALCANVASADAPTER.CPP
============================================================================================================================================*/

#include "Engine/Workspaces/Shared/MaterialCanvasAdapter.h"
#include "Engine/Constants/EngineConstants.h"
#include "Engine/Components/Overlays/ToolShelf.h"
#include "Engine/Components/Panes/OutlinerPanel.h"
#include "Engine/Components/Panes/WorkspaceAppearance.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>

namespace Frontier::Workspaces::Shared
{

namespace
{

constexpr ColorRgba kMaterialAccent { 224u, 178u, 112u, 255u };

void MixSignatureBits(uint64_t& InOutHash, const void* Bytes, std::size_t Count) noexcept
{
    const auto* Words = static_cast<const uint8_t*>(Bytes);
    for (std::size_t I = 0u; I < Count; ++I)
    {
        InOutHash = (InOutHash ^ static_cast<uint64_t>(Words[I])) * Frontier::Constants::Fnv1a64Prime;
    }
}

void MixSignatureFloat(uint64_t& InOutHash, float V) noexcept
{
    uint32_t Bits = 0u;
    std::memcpy(&Bits, &V, sizeof(Bits));
    MixSignatureBits(InOutHash, &Bits, sizeof(Bits));
}

// Optical signature excludes BindlessChannelBindings: Paint/Bake own texture ordinals independently.
[[nodiscard]] uint64_t ComputeOpticalMaterialSignature(const MaterialSpace::SurfaceMaterial& Mat) noexcept
{
    uint64_t H = Frontier::Constants::Fnv1a64OffsetBasis;
    const auto MixRgb = [&H](Mathematics::LinearRGB C) noexcept
    {
        MixSignatureFloat(H, C.R); MixSignatureFloat(H, C.G); MixSignatureFloat(H, C.B);
    };
    MixRgb(Mat.Diffuse.BaseColor);
    MixSignatureFloat(H, Mat.Diffuse.BaseWeight);
    MixSignatureFloat(H, Mat.Diffuse.DiffuseRoughness);
    MixSignatureFloat(H, Mat.Specular.Roughness);
    MixSignatureFloat(H, Mat.Specular.Metalness);
    MixSignatureFloat(H, Mat.Specular.DielectricIOR);
    MixSignatureFloat(H, Mat.Specular.Anisotropy);
    MixRgb(Mat.Specular.EdgeTintF82);
    MixSignatureFloat(H, Mat.Clearcoat.CoatWeight);
    MixSignatureFloat(H, Mat.Clearcoat.CoatRoughness);
    MixSignatureFloat(H, Mat.Transmission.TransmissionWeight);
    MixSignatureFloat(H, Mat.Transmission.AbbeDispersionNumber);
    MixSignatureFloat(H, Mat.PorosityLight.BlackbodyTemperatureKelvin);
    MixSignatureFloat(H, Mat.PorosityLight.EmissionLuminanceNits);
    MixSignatureFloat(H, static_cast<float>(Mat.PorosityLight.DynamicDisplaySlot));
    return H;
}

[[nodiscard]] MaterialSpace::Dynamic::DynamicMaterialRecipe SeedRecipeFromEntityMaterial(
    const MaterialSpace::SurfaceMaterial& WorldMat,
    Mathematics::Axis3D                   LocalHalfExtents,
    std::string_view                      EntityTitle)
{
    using namespace MaterialSpace::Dynamic;
    DynamicMaterialRecipe Recipe {};
    Recipe.RecipeId        = "scene-entity-finish";
    Recipe.DisplayTitle    = std::string(EntityTitle) + " Finish";
    Recipe.CategoryLabel   = "Scene Entity";
    Recipe.SummaryNote     = "Live shared-layer OpenPBR entity finish";
    Recipe.PresetIdentity  = DynamicPresetIdentity::SurfaceMaterialTransition;
    Recipe.PrimaryFinish   = WorldMat;
    Recipe.SecondaryFinish = WorldMat;

    MaterialLayerEntry BaseLayer {};
    BaseLayer.LayerTitle        = "Entity Base Finish";
    BaseLayer.Category          = MaterialLayerCategory::FinishLayer;
    BaseLayer.VisibilityEnabled = true;
    BaseLayer.LayerOpacity      = 1.0f;
    BaseLayer.ChannelMask       = static_cast<uint32_t>(BlendChannelBitmask::ChannelAllOptical);
    BaseLayer.FinishMaterial    = WorldMat;
    BaseLayer.SecondaryFinish   = WorldMat;
    Recipe.LayerStack.Layers.push_back(BaseLayer);

    Recipe.Parameters.ClockSeconds       = 0.0f;
    Recipe.Parameters.AnimationSpeed     = 0.0f;
    Recipe.Parameters.TransitionProgress = 0.0f;
    Recipe.Parameters.PrimaryColorRgba   = {
        WorldMat.Diffuse.BaseColor.R, WorldMat.Diffuse.BaseColor.G, WorldMat.Diffuse.BaseColor.B, 1.0f };
    Recipe.Parameters.SecondaryColorRgba = Recipe.Parameters.PrimaryColorRgba;
    Recipe.Parameters.OpticalIor         = WorldMat.Specular.DielectricIOR;
    Recipe.Parameters.AssetBoundsMinPad  = { -LocalHalfExtents.X, -LocalHalfExtents.Y, -LocalHalfExtents.Z, 0.0f };
    Recipe.Parameters.AssetBoundsMaxPad  = {  LocalHalfExtents.X,  LocalHalfExtents.Y,  LocalHalfExtents.Z, 0.0f };
    SynchronizeRecipeParameters(Recipe);
    return Recipe;
}

void RefreshRecipeBaseFinishFromWorld(
    MaterialSpace::Dynamic::DynamicMaterialRecipe& Recipe,
    const MaterialSpace::SurfaceMaterial&          WorldMat) noexcept
{
    Recipe.PrimaryFinish = WorldMat;
    Recipe.Parameters.PrimaryColorRgba = {
        WorldMat.Diffuse.BaseColor.R, WorldMat.Diffuse.BaseColor.G, WorldMat.Diffuse.BaseColor.B, 1.0f };
    Recipe.Parameters.OpticalIor = WorldMat.Specular.DielectricIOR;
    if (!Recipe.LayerStack.Layers.empty() &&
        Recipe.LayerStack.Layers.front().Category == MaterialSpace::Dynamic::MaterialLayerCategory::FinishLayer)
    {
        Recipe.LayerStack.Layers.front().FinishMaterial = WorldMat;
    }
    MaterialSpace::Dynamic::SynchronizeRecipeParameters(Recipe);
}

// Composites an authored scene entity's PrimaryFinish + visible FinishLayer stack without invoking any
// procedural preset animation (which hardcodes CoatWeight / Roughness / Metalness per preset identity).
[[nodiscard]] MaterialSpace::SurfaceMaterial ResolveAuthoredLayerStack(
    const MaterialSpace::Dynamic::DynamicMaterialRecipe& Recipe) noexcept
{
    using namespace MaterialSpace::Dynamic;
    MaterialSpace::SurfaceMaterial Out = Recipe.PrimaryFinish;
    const auto LerpF = [](float A, float B, float W) noexcept { return A + (B - A) * W; };
    const auto LerpC = [&LerpF](Mathematics::LinearRGB A, Mathematics::LinearRGB B, float W) noexcept
    {
        return Mathematics::LinearRGB{ LerpF(A.R, B.R, W), LerpF(A.G, B.G, W), LerpF(A.B, B.B, W) };
    };
    const auto& Stack = Recipe.LayerStack.Layers;
    const bool HasBaseFinish = !Stack.empty() && Stack.front().Category == MaterialLayerCategory::FinishLayer;
    if (HasBaseFinish && !Recipe.LayerStack.QueryLayerEffectiveVisibility(0u))
    {
        Out.Diffuse.BaseWeight      = 0.0f;
        Out.Specular.SpecularWeight = 0.0f;
        Out.Clearcoat.CoatWeight    = 0.0f;
    }
    const std::size_t StartIdx = HasBaseFinish ? 1u : 0u;
    for (std::size_t I = StartIdx; I < Stack.size(); ++I)
    {
        if (!Recipe.LayerStack.QueryLayerEffectiveVisibility(I)) continue;
        const auto& L = Stack[I];
        if (L.Category != MaterialLayerCategory::FinishLayer && L.Category != MaterialLayerCategory::SurfaceTransitionLayer)
        {
            continue;
        }
        const float W = std::clamp(L.LayerOpacity, 0.0f, 1.0f);
        if (W <= 1.0e-4f) continue;
        const auto& Src = L.FinishMaterial;
        const uint32_t M = L.ChannelMask;
        if ((M & static_cast<uint32_t>(BlendChannelBitmask::ChannelAlbedo)) != 0u)
        {
            Out.Diffuse.BaseColor        = LerpC(Out.Diffuse.BaseColor, Src.Diffuse.BaseColor, W);
            Out.Diffuse.BaseWeight       = LerpF(Out.Diffuse.BaseWeight, Src.Diffuse.BaseWeight, W);
            Out.Diffuse.DiffuseRoughness = LerpF(Out.Diffuse.DiffuseRoughness, Src.Diffuse.DiffuseRoughness, W);
        }
        if ((M & static_cast<uint32_t>(BlendChannelBitmask::ChannelRoughness)) != 0u)
        {
            Out.Specular.Roughness     = LerpF(Out.Specular.Roughness, Src.Specular.Roughness, W);
            Out.Specular.DielectricIOR = LerpF(Out.Specular.DielectricIOR, Src.Specular.DielectricIOR, W);
            Out.Specular.Anisotropy    = LerpF(Out.Specular.Anisotropy, Src.Specular.Anisotropy, W);
            Out.Specular.EdgeTintF82   = LerpC(Out.Specular.EdgeTintF82, Src.Specular.EdgeTintF82, W);
        }
        if ((M & static_cast<uint32_t>(BlendChannelBitmask::ChannelMetalness)) != 0u)
        {
            Out.Specular.Metalness = LerpF(Out.Specular.Metalness, Src.Specular.Metalness, W);
        }
        if ((M & static_cast<uint32_t>(BlendChannelBitmask::ChannelClearcoat)) != 0u)
        {
            Out.Clearcoat.CoatWeight    = LerpF(Out.Clearcoat.CoatWeight, Src.Clearcoat.CoatWeight, W);
            Out.Clearcoat.CoatRoughness = LerpF(Out.Clearcoat.CoatRoughness, Src.Clearcoat.CoatRoughness, W);
            Out.Clearcoat.CoatIOR       = LerpF(Out.Clearcoat.CoatIOR, Src.Clearcoat.CoatIOR, W);
        }
        if ((M & static_cast<uint32_t>(BlendChannelBitmask::ChannelThinFilm)) != 0u)
        {
            Out.ThinFilm.ThinFilmWeight              = LerpF(Out.ThinFilm.ThinFilmWeight, Src.ThinFilm.ThinFilmWeight, W);
            Out.ThinFilm.ThinFilmThicknessNanometers = LerpF(Out.ThinFilm.ThinFilmThicknessNanometers, Src.ThinFilm.ThinFilmThicknessNanometers, W);
            Out.ThinFilm.ThinFilmIOR                 = LerpF(Out.ThinFilm.ThinFilmIOR, Src.ThinFilm.ThinFilmIOR, W);
        }
        if ((M & static_cast<uint32_t>(BlendChannelBitmask::ChannelIncandescence)) != 0u)
        {
            Out.PorosityLight.EmissionLuminanceNits = LerpF(Out.PorosityLight.EmissionLuminanceNits, Src.PorosityLight.EmissionLuminanceNits, W);
            Out.PorosityLight.EmissionTint          = LerpC(Out.PorosityLight.EmissionTint, Src.PorosityLight.EmissionTint, W);
        }
        if ((M & static_cast<uint32_t>(BlendChannelBitmask::ChannelOpacityCutout)) != 0u)
        {
            Out.Transmission.TransmissionWeight = LerpF(Out.Transmission.TransmissionWeight, Src.Transmission.TransmissionWeight, W);
        }
    }
    MaterialSpace::SanitizeSurfaceMaterial(Out);
    return Out;
}

} // namespace

void MaterialCanvasAdapter::ResetWorldBindings() noexcept
{
    SaveActiveTabBackToDocument();
    DocumentsBySlotId.clear();
    Slices.clear();
    ActiveSlot        = {};
    ActiveObjectIndex = 0u;
    LastObservedReadingRevision = 0ull;
    RecipeDirty = false;
}

void MaterialCanvasAdapter::ActivateReading(const World::WorkspaceLayerReading& NextReading)
{
    WorkspaceCanvasAdapter::ActivateReading(NextReading);
    SynchronizeFromWorld();
}

OutlinerSlotToken MaterialCanvasAdapter::ResolveTargetSlot(std::size_t& OutObjectIndex) const noexcept
{
    OutObjectIndex = 0u;
    if (Slices.empty())
    {
        return {};
    }
    if (Host.Outliner != nullptr)
    {
        const OutlinerSlotToken Primary = Host.Outliner->QueryPrimarySelection();
        for (const ActiveLayerGeometrySlice& S : Slices)
        {
            if (S.Slot == Primary)
            {
                OutObjectIndex = S.ObjectIndex;
                return S.Slot;
            }
        }
    }
    OutObjectIndex = Slices.front().ObjectIndex;
    return Slices.front().Slot;
}

void MaterialCanvasAdapter::SaveActiveTabBackToDocument()
{
    if (!ActiveSlot.Valid() || Session.DocumentTabs.empty() ||
        Session.ActiveTabIndex >= Session.DocumentTabs.size())
    {
        return;
    }
    if (auto It = DocumentsBySlotId.find(ActiveSlot.Identifier); It != DocumentsBySlotId.end())
    {
        It->second.Document = Session.DocumentTabs[Session.ActiveTabIndex];
    }
}

void MaterialCanvasAdapter::SwitchActiveEntity(OutlinerSlotToken Slot, std::size_t ObjectIndex)
{
    if (!Slot.Valid() || Slot == ActiveSlot)
    {
        return;
    }
    SaveActiveTabBackToDocument();
    ActiveSlot        = Slot;
    ActiveObjectIndex = ObjectIndex;

    auto [It, Inserted] = DocumentsBySlotId.try_emplace(Slot.Identifier);
    MaterialEntityDocument& Doc = It->second;
    if (Inserted)
    {
        const MaterialSpace::SurfaceMaterial WorldMat = QueryShowcaseObjectMaterial(*Host.Bundle, ObjectIndex);
        std::string EntityTitle = Host.Bundle->Objects[ObjectIndex].Title;
        if (const OutlinerRecordEntry* Rec = FindOutlinerEntry(Host, Slot))
        {
            EntityTitle = Rec->Title;
        }
        Mathematics::Axis3D Half { 0.5f, 0.5f, 0.5f };
        const uint32_t ClusterIdx = Host.Bundle->Objects[ObjectIndex].ClusterInstanceIndex;
        if (ClusterIdx < Host.Bundle->Scene.ClusterInstances.size())
        {
            Half = Host.Bundle->Scene.ClusterInstances[ClusterIdx].LocalHalfExtents;
        }
        Doc.Slot                       = Slot;
        Doc.Geometry                   = EnsureGeometryRevisionToken(Host, Host.InstanceResolver ? Host.InstanceResolver(Slot) : World::InstanceToken{});
        Doc.Document.TabTitle          = EntityTitle;
        Doc.Document.Recipe            = SeedRecipeFromEntityMaterial(WorldMat, Half, EntityTitle);
        Doc.Document.SelectedLayerIndex = 0u;
        Doc.LastPublishedWorldSignature = ComputeOpticalMaterialSignature(WorldMat);
        Doc.LastObservedWorldSignature  = Doc.LastPublishedWorldSignature;
    }

    Session.DocumentTabs.clear();
    Session.DocumentTabs.push_back(Doc.Document);
    Session.ActiveTabIndex       = 0u;
    Session.ActiveSpecimen       = PreviewSpecimenGeometry::ShaderballPedestal; // Unused: unified world viewport renders the entity itself
    Session.PlaybackRunning      = false;
    Session.DirtyPreviewRequested = false;
    Session.StatusMessage        = Doc.Document.TabTitle + " · live scene entity";
    RecipeDirty                  = false;
}

void MaterialCanvasAdapter::SynchronizeFromWorld()
{
    if (Host.Bundle == nullptr || Host.Outliner == nullptr || Host.Layers == nullptr)
    {
        OverlayReading.BoundInstanceCount = 0u;
        OverlayReading.EmptyReading       = true;
        return;
    }
    Slices = CollectActiveLayerGeometry(Host, World::WorkspaceAccessBit::Material);
    LastObservedReadingRevision = Reading.ReadingRevision;
    OverlayReading.BoundInstanceCount = static_cast<uint32_t>(Slices.size());
    OverlayReading.EmptyReading       = QueryReadingEmpty();

    if (Slices.empty())
    {
        SaveActiveTabBackToDocument();
        ActiveSlot = {};
        OverlayReading.StatusLine = "Material · no active layer entities";
        return;
    }

    std::size_t TargetObjIdx = 0u;
    const OutlinerSlotToken Target = ResolveTargetSlot(TargetObjIdx);
    SwitchActiveEntity(Target, TargetObjIdx);
    if (!ActiveSlot.Valid() || Session.DocumentTabs.empty())
    {
        return;
    }

    auto& Doc = DocumentsBySlotId[ActiveSlot.Identifier];
    const MaterialSpace::SurfaceMaterial WorldMat = QueryShowcaseObjectMaterial(*Host.Bundle, ActiveObjectIndex);
    const uint64_t WorldSig = ComputeOpticalMaterialSignature(WorldMat);
    if (WorldSig != Doc.LastObservedWorldSignature &&
        WorldSig != Doc.LastPublishedWorldSignature &&
        !ApplyingExternalWorldSeed)
    {
        // External Scene edit (Outliner swatch / ContentBrowser material drop) -> reseed base finish without losing stack.
        RefreshRecipeBaseFinishFromWorld(Session.AccessActiveRecipe(), WorldMat);
        Doc.ProceduralPresetActive = false;
        RecipeDirty = false;
    }
    Doc.LastObservedWorldSignature = WorldSig;

    const auto& Recipe = Session.InspectActiveRecipe();
    char Detail[192] {};
    std::snprintf(
        Detail, sizeof(Detail), "%s · %zu layer(s) · coat %.2f / rough %.2f",
        Doc.Document.TabTitle.c_str(),
        Recipe.LayerStack.Layers.size(),
        static_cast<double>(WorldMat.Clearcoat.CoatWeight),
        static_cast<double>(WorldMat.Clearcoat.CoatRoughness));
    OverlayReading.StatusLine = Detail;
}

bool MaterialCanvasAdapter::PublishActiveRecipeToWorld(bool ForcePublish)
{
    if (Host.Bundle == nullptr || !ActiveSlot.Valid() ||
        ActiveObjectIndex >= Host.Bundle->Objects.size() || Session.DocumentTabs.empty())
    {
        return false;
    }
    SaveActiveTabBackToDocument();
    auto& Doc = DocumentsBySlotId[ActiveSlot.Identifier];
    auto& Recipe = Session.AccessActiveRecipe();
    MaterialSpace::Dynamic::SynchronizeRecipeParameters(Recipe);

    if (!ForcePublish && !RecipeDirty)
    {
        return false;
    }
    const MaterialSpace::SurfaceMaterial WorldMat = QueryShowcaseObjectMaterial(*Host.Bundle, ActiveObjectIndex);
    MaterialSpace::SurfaceMaterial NextMat {};
    if (Doc.ProceduralPresetActive)
    {
        const MaterialSpace::Dynamic::DynamicSurfaceQuery Query {};
        NextMat = MaterialSpace::Dynamic::ResolveDynamicSurface(Recipe, Recipe.Parameters, Query).Material;
    }
    else
    {
        NextMat = ResolveAuthoredLayerStack(Recipe);
    }
    NextMat.Channels     = WorldMat.Channels; // Preserve Paint/Bake albedo, normal, ORM & coat slices across material edits.
    NextMat.MaterialName = Recipe.DisplayTitle;

    const uint64_t WorldSig = ComputeOpticalMaterialSignature(WorldMat);
    const uint64_t NextSig  = ComputeOpticalMaterialSignature(NextMat);
    if (!ForcePublish && !RecipeDirty && NextSig == WorldSig)
    {
        return false;
    }
    if (NextSig == WorldSig && !ForcePublish)
    {
        RecipeDirty = false;
        return false;
    }

    ApplyingExternalWorldSeed = true;
    const bool Published = AssignShowcaseObjectMaterialFast(*Host.Bundle, Host.Outliner, ActiveObjectIndex, NextMat);
    ApplyingExternalWorldSeed = false;
    if (!Published)
    {
        return false;
    }

    if (Host.Revisions != nullptr)
    {
        if (!Doc.Geometry.QueryValid() && Host.InstanceResolver)
        {
            Doc.Geometry = EnsureGeometryRevisionToken(Host, Host.InstanceResolver(ActiveSlot));
        }
        if (Doc.Geometry.QueryValid())
        {
            (void)Host.Revisions->PublishSurfaceTextureEdit(Doc.Geometry);
        }
    }
    Doc.LastPublishedWorldSignature = NextSig;
    Doc.LastObservedWorldSignature  = NextSig;
    RecipeDirty = false;
    ++LastFlushRevision;
    ++MutationRevision;
    Session.LastCompiledSignatureHash = MaterialSpace::Dynamic::CompileMaterialLayerStack(Recipe).StructuralHash;
    if (Host.WorldEditedSink)
    {
        Host.WorldEditedSink(1ull);
    }
    return true;
}

bool MaterialCanvasAdapter::FlushToWorld()
{
    if (ActiveSlot.Valid())
    {
        return PublishActiveRecipeToWorld(false);
    }
    return false;
}

bool MaterialCanvasAdapter::AssignClearcoatOnActiveEntity(float CoatWeight, float CoatRoughness)
{
    if (!ActiveSlot.Valid()) return false;
    SynchronizeFromWorld();
    if (!ActiveSlot.Valid()) return false;

    DocumentsBySlotId[ActiveSlot.Identifier].ProceduralPresetActive = false;
    auto& Recipe = Session.AccessActiveRecipe();
    const float SafeWeight = std::clamp(CoatWeight, 0.0f, 1.0f);
    const float SafeRough  = std::clamp(CoatRoughness, 0.025f, 1.0f);
    Recipe.PrimaryFinish.Clearcoat.CoatWeight    = SafeWeight;
    Recipe.PrimaryFinish.Clearcoat.CoatRoughness = SafeRough;
    bool TouchedLayer = false;
    for (auto& Layer : Recipe.LayerStack.Layers)
    {
        if (Layer.Category == MaterialSpace::Dynamic::MaterialLayerCategory::FinishLayer)
        {
            Layer.FinishMaterial.Clearcoat.CoatWeight    = SafeWeight;
            Layer.FinishMaterial.Clearcoat.CoatRoughness = SafeRough;
            Layer.ChannelMask |= static_cast<uint32_t>(MaterialSpace::Dynamic::BlendChannelBitmask::ChannelClearcoat);
            TouchedLayer = true;
        }
    }
    if (!TouchedLayer)
    {
        MaterialSpace::Dynamic::MaterialLayerEntry CoatLayer {};
        CoatLayer.LayerTitle        = "Automotive Clearcoat";
        CoatLayer.Category          = MaterialSpace::Dynamic::MaterialLayerCategory::FinishLayer;
        CoatLayer.FinishMaterial    = Recipe.PrimaryFinish;
        CoatLayer.FinishMaterial.Clearcoat.CoatWeight    = SafeWeight;
        CoatLayer.FinishMaterial.Clearcoat.CoatRoughness = SafeRough;
        Recipe.LayerStack.Layers.push_back(CoatLayer);
    }
    RecipeDirty = true;
    return PublishActiveRecipeToWorld(true);
}

bool MaterialCanvasAdapter::TintActiveEntityBaseColor(Mathematics::LinearRGB LinearTint)
{
    if (!ActiveSlot.Valid()) return false;
    SynchronizeFromWorld();
    if (!ActiveSlot.Valid()) return false;
    DocumentsBySlotId[ActiveSlot.Identifier].ProceduralPresetActive = false;
    auto& Recipe = Session.AccessActiveRecipe();
    Recipe.PrimaryFinish.Diffuse.BaseColor = LinearTint;
    Recipe.Parameters.PrimaryColorRgba = { LinearTint.R, LinearTint.G, LinearTint.B, 1.0f };
    for (auto& Layer : Recipe.LayerStack.Layers)
    {
        if (Layer.Category == MaterialSpace::Dynamic::MaterialLayerCategory::FinishLayer)
        {
            Layer.FinishMaterial.Diffuse.BaseColor = LinearTint;
        }
    }
    RecipeDirty = true;
    return PublishActiveRecipeToWorld(true);
}

bool MaterialCanvasAdapter::AssignRoughnessMetalnessOnActiveEntity(float Roughness, float Metalness)
{
    if (!ActiveSlot.Valid()) return false;
    SynchronizeFromWorld();
    if (!ActiveSlot.Valid()) return false;
    DocumentsBySlotId[ActiveSlot.Identifier].ProceduralPresetActive = false;
    auto& Recipe = Session.AccessActiveRecipe();
    const float R = std::clamp(Roughness, 0.025f, 1.0f);
    const float M = std::clamp(Metalness, 0.0f, 1.0f);
    Recipe.PrimaryFinish.Specular.Roughness = R;
    Recipe.PrimaryFinish.Specular.Metalness = M;
    for (auto& Layer : Recipe.LayerStack.Layers)
    {
        if (Layer.Category == MaterialSpace::Dynamic::MaterialLayerCategory::FinishLayer)
        {
            Layer.FinishMaterial.Specular.Roughness = R;
            Layer.FinishMaterial.Specular.Metalness = M;
        }
    }
    RecipeDirty = true;
    return PublishActiveRecipeToWorld(true);
}

bool MaterialCanvasAdapter::ApplyPresetToActiveEntity(MaterialSpace::Dynamic::DynamicPresetIdentity Identity)
{
    if (!ActiveSlot.Valid()) return false;
    SynchronizeFromWorld();
    if (!ActiveSlot.Valid()) return false;
    const MaterialSpace::SurfaceMaterial PrevWorld = QueryShowcaseObjectMaterial(*Host.Bundle, ActiveObjectIndex);
    Session.SelectPresetIdentity(Identity);
    DocumentsBySlotId[ActiveSlot.Identifier].ProceduralPresetActive = true;
    auto& Recipe = Session.AccessActiveRecipe();
    Recipe.Parameters.AssetBoundsMinPad = {
        -Host.Bundle->Objects[ActiveObjectIndex].DimensionsMeters.X * 0.5f,
        -Host.Bundle->Objects[ActiveObjectIndex].DimensionsMeters.Y * 0.5f,
        -Host.Bundle->Objects[ActiveObjectIndex].DimensionsMeters.Z * 0.5f, 0.0f };
    Recipe.Parameters.AssetBoundsMaxPad = {
         Host.Bundle->Objects[ActiveObjectIndex].DimensionsMeters.X * 0.5f,
         Host.Bundle->Objects[ActiveObjectIndex].DimensionsMeters.Y * 0.5f,
         Host.Bundle->Objects[ActiveObjectIndex].DimensionsMeters.Z * 0.5f, 0.0f };
    Recipe.DisplayTitle = DocumentsBySlotId[ActiveSlot.Identifier].Document.TabTitle + " · " + Recipe.DisplayTitle;
    (void)PrevWorld;
    RecipeDirty = true;
    return PublishActiveRecipeToWorld(true);
}

bool MaterialCanvasAdapter::SelectEntityInActiveLayer(OutlinerSlotToken Slot)
{
    if (Host.Outliner == nullptr) return false;
    for (const auto& S : Slices)
    {
        if (S.Slot == Slot)
        {
            Host.Outliner->SelectSingle(Slot);
            SynchronizeFromWorld();
            return ActiveSlot == Slot;
        }
    }
    return false;
}

MaterialSpace::SurfaceMaterial MaterialCanvasAdapter::QueryActiveEntityWorldMaterial() const
{
    return (Host.Bundle != nullptr) ? QueryShowcaseObjectMaterial(*Host.Bundle, ActiveObjectIndex) : MaterialSpace::SurfaceMaterial{};
}

bool MaterialCanvasAdapter::HandleCanvasPointer(const CanvasPointerSample& Sample)
{
    if (!Sample.PrimaryPressed || Host.Bundle == nullptr)
    {
        return false;
    }
    const Point2D P = Sample.LogicalCursor;
    const MaterialSpace::SurfaceMaterial Cur = QueryActiveEntityWorldMaterial();
    if (LastCoatDownRect.Contains(P))
    {
        return AssignClearcoatOnActiveEntity(std::max(0.0f, Cur.Clearcoat.CoatWeight - 0.2f), Cur.Clearcoat.CoatRoughness);
    }
    if (LastCoatUpRect.Contains(P))
    {
        return AssignClearcoatOnActiveEntity(std::min(1.0f, Cur.Clearcoat.CoatWeight + 0.2f), Cur.Clearcoat.CoatRoughness);
    }
    if (LastGlossRect.Contains(P))
    {
        return AssignClearcoatOnActiveEntity(std::max(0.4f, Cur.Clearcoat.CoatWeight), 0.04f);
    }
    if (LastSatinRect.Contains(P))
    {
        return AssignClearcoatOnActiveEntity(std::max(0.4f, Cur.Clearcoat.CoatWeight), 0.28f);
    }
    if (LastPresetRect.Contains(P))
    {
        Session.SelectNextPreset();
        RecipeDirty = true;
        return PublishActiveRecipeToWorld(true);
    }
    if (!Sample.LogicalCanvas.Contains(P) || OverlayReading.EmptyReading)
    {
        return false;
    }

    const float NormU = (P.X - Sample.LogicalCanvas.X) / std::max(1.0f, Sample.LogicalCanvas.Width);
    const float NormV = (P.Y - Sample.LogicalCanvas.Y) / std::max(1.0f, Sample.LogicalCanvas.Height);
    const SurfaceRayHitReading Hit = RaycastActiveLayerGeometry(
        Host, World::WorkspaceAccessBit::Material, Host.Bundle->EditorCamera, NormU, NormV);
    if (Hit.Hit && Hit.Slot != ActiveSlot)
    {
        return SelectEntityInActiveLayer(Hit.Slot);
    }
    return false;
}

void MaterialCanvasAdapter::PresentOverlay(
    PixelSpace&                                    Surface,
    const GeometricRaster::PerspectiveCameraBasis& Camera,
    Rectangle2D                                    LogicalCanvas)
{
    (void)Camera;
    if (Host.Bundle == nullptr || Host.Outliner == nullptr) return;
    SynchronizeFromWorld();
    if (OverlayReading.EmptyReading)
    {
        PresentEmptyLayerHint(Surface, LogicalCanvas, ConstructEmptyLayerHint(), kMaterialAccent);
        return;
    }
    PresentCanvasHudPill(Surface, LogicalCanvas, "Material · Live Entity", OverlayReading.StatusLine, kMaterialAccent);

    const MaterialSpace::SurfaceMaterial Cur = QueryActiveEntityWorldMaterial();
    const float ChipY = LogicalCanvas.Bottom() - 34.0f;
    const float StartX = LogicalCanvas.X + 12.0f;
    LastCoatDownRect = { StartX,         ChipY, 64.0f, 24.0f };
    LastCoatUpRect   = { StartX + 70.0f, ChipY, 64.0f, 24.0f };
    LastGlossRect    = { StartX + 140.0f,ChipY, 72.0f, 24.0f };
    LastSatinRect    = { StartX + 218.0f,ChipY, 72.0f, 24.0f };
    LastPresetRect   = { StartX + 296.0f,ChipY, 96.0f, 24.0f };

    auto DrawChip = [&](Rectangle2D R, std::string_view Label, bool Active)
    {
        Surface.FillRectangle(R, Active ? ColorRgba{ 74u, 56u, 32u, 235u } : ColorRgba{ 20u, 24u, 31u, 225u }, 12.0f);
        Surface.StrokeRectangle(R, Active ? kMaterialAccent : kMaterialAccent.WithAlpha(120u), 12.0f, 1.0f);
        ConstructCenteredCanvasText(
            Surface, R, Active ? FontWeightClass::SemiBold : FontWeightClass::Medium, 10.5f,
            ColorRgba{ 242u, 234u, 220u, 255u }, Label);
    };
    DrawChip(LastCoatDownRect, "Coat -",  false);
    DrawChip(LastCoatUpRect,   "Coat +",  false);
    DrawChip(LastGlossRect,    "Gloss",   Cur.Clearcoat.CoatRoughness <= 0.08f && Cur.Clearcoat.CoatWeight > 0.2f);
    DrawChip(LastSatinRect,    "Satin",   Cur.Clearcoat.CoatRoughness > 0.20f && Cur.Clearcoat.CoatWeight > 0.2f);
    DrawChip(LastPresetRect,   "Next Recipe", false);
}

bool MaterialCanvasAdapter::VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept
{
    if (Directive.Workspace == nullptr || Directive.Group == nullptr || Directive.Tool == nullptr ||
        std::string_view(Directive.Workspace->Key) != "Material")
    {
        return false;
    }
    const std::string_view G = Directive.Group->Key;
    const std::string_view T = Directive.Tool->Key;
    if (OverlayReading.EmptyReading)
    {
        return false;
    }
    if (G == "preview")
    {
        return (T == "fit-view" || T == "uv-checker"); // Specimen sphere/cloth/cube/plane honestly retired on scene entities
    }
    if (G == "channels" || G == "layers" || G == "dynamics" || G == "assign" || G == "library")
    {
        if (G == "layers" && (T == "remove-layer" || T == "toggle-visible" || T == "toggle-solo"))
        {
            return !Session.InspectActiveRecipe().LayerStack.Layers.empty();
        }
        if (G == "library" && T == "browse") return false; // Single shared ContentBrowser handles drops in Scene
        if (G == "library" && T == "load-preset") return !LastSavedRecipePath.empty();
        return true;
    }
    return false;
}

void MaterialCanvasAdapter::ExecuteToolDeckDirective(const ToolDeckDirective& Directive)
{
    if (!VerifyToolDeckSupport(Directive)) return;
    SynchronizeFromWorld();
    const std::string_view G = Directive.Group->Key;
    const std::string_view T = Directive.Tool->Key;
    bool Mutated = true;

    if (G == "assign")
    {
        if      (T == "open-tab" || T == "reset-preset") Session.ResetActivePreset();
        else if (T == "next-tab" || T == "close-tab")
        {
            // Cycle to next entity in the active Material layer (each entity owns its own intra-document tab).
            if (Slices.size() > 1u)
            {
                std::size_t CurIdx = 0u;
                for (std::size_t I = 0u; I < Slices.size(); ++I) if (Slices[I].Slot == ActiveSlot) CurIdx = I;
                const std::size_t NextIdx = (T == "close-tab")
                    ? (CurIdx + Slices.size() - 1u) % Slices.size()
                    : (CurIdx + 1u) % Slices.size();
                (void)SelectEntityInActiveLayer(Slices[NextIdx].Slot);
            }
            Mutated = false;
        }
    }
    else if (G == "layers")
    {
        if      (T == "add-procedural") Session.AppendProceduralLayer();
        else if (T == "add-transition") Session.AppendTransitionLayer();
        else if (T == "remove-layer")   Session.RemoveSelectedLayer();
        else if (T == "toggle-visible") Session.AssignLayerVisibility(Session.QuerySelectedLayerIndex(), Directive.ToggleOn);
        else if (T == "toggle-solo")    Session.AssignLayerSolo(Session.QuerySelectedLayerIndex(), Directive.ToggleOn);
        else if (T == "recompile")      Session.LastCompiledSignatureHash = MaterialSpace::Dynamic::CompileMaterialLayerStack(Session.AccessActiveRecipe()).StructuralHash;
    }
    else if (G == "dynamics")
    {
        if      (T == "playback")       { Session.PlaybackRunning = Directive.ToggleOn; Mutated = false; }
        else if (T == "impact-pulse")   Session.TriggerViewportImpactPulse({ 0.28f, 0.24f, 0.92f });
        else if (T == "step-transition")Session.StepTransitionProgress(0.1f);
        else if (T == "reset-clock")    { Session.PlaybackClockSeconds = 0.0; Session.AdvanceSimulationClock(0.0); }
    }
    else if (G == "library")
    {
        if      (T == "next-preset")    Session.SelectNextPreset();
        else if (T == "duplicate")      Session.DuplicateActiveTab();
        else if (T == "save-preset")
        {
            LastSavedRecipePath = (std::filesystem::temp_directory_path() / "frontier_shared_entity.fmaterial").string();
            (void)Session.SaveActiveRecipeToFile(LastSavedRecipePath, nullptr);
            Mutated = false;
        }
        else if (T == "load-preset")    (void)Session.LoadRecipeFromFile(LastSavedRecipePath, nullptr);
        else if (T == "bake-channels")  { Mutated = false; }
    }
    else
    {
        Mutated = false;
    }

    if (Mutated)
    {
        if (G == "dynamics" || G == "layers" ||
            (G == "assign" && T == "reset-preset") ||
            (G == "library" && (T == "next-preset" || T == "load-preset")))
        {
            DocumentsBySlotId[ActiveSlot.Identifier].ProceduralPresetActive = true;
        }
        RecipeDirty = true;
        (void)PublishActiveRecipeToWorld(true);
    }
}

void MaterialCanvasAdapter::SynchronizeToolDeckReading(ToolShelf& Deck)
{
    if (std::string_view(Deck.QueryActiveWorkspace().Key) != "Material" || Session.DocumentTabs.empty())
    {
        return;
    }
    const auto& Layers = Session.InspectActiveRecipe().LayerStack.Layers;
    if (!Layers.empty() && Session.QuerySelectedLayerIndex() < Layers.size())
    {
        const auto& Sel = Layers[Session.QuerySelectedLayerIndex()];
        Deck.AssignToolToggle("layers", "toggle-visible", Sel.VisibilityEnabled);
        Deck.AssignToolToggle("layers", "toggle-solo",    Sel.SoloEnabled);
    }
    Deck.AssignToolToggle("dynamics", "playback", Session.PlaybackRunning);
}

} // namespace Frontier::Workspaces::Shared
