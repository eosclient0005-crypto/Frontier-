#==========================================================================================================================================
#                                                           MATERIALS.PY
#==========================================================================================================================================
# 🧩 Shared finish table: one key drives the SolidArc matcap, the glTF metallic-roughness factors and the OBJ library.

StudioFinishes = {
    'CameraShell':     {'Matcap': 'GunmetalAnodized', 'BaseColour': (0.150, 0.155, 0.166), 'Metallic': 1.00, 'Roughness': 0.46},
    'AnodizedBlack':   {'Matcap': 'GunmetalAnodized', 'BaseColour': (0.082, 0.085, 0.092), 'Metallic': 1.00, 'Roughness': 0.38},
    'SatinAluminium':  {'Matcap': 'SatinAluminium',   'BaseColour': (0.790, 0.805, 0.840), 'Metallic': 1.00, 'Roughness': 0.34},
    'BrushedSteel':    {'Matcap': 'BrushedSteel',     'BaseColour': (0.660, 0.672, 0.700), 'Metallic': 1.00, 'Roughness': 0.26},
    'PolishedChrome':  {'Matcap': 'ClassAChrome',     'BaseColour': (0.952, 0.958, 0.972), 'Metallic': 1.00, 'Roughness': 0.055},
    'TurnedBrass':     {'Matcap': 'TurnedBrass',      'BaseColour': (0.862, 0.682, 0.336), 'Metallic': 1.00, 'Roughness': 0.30},
    'CarbonFibre':     {'Matcap': 'CarbonFibre',      'BaseColour': (0.062, 0.064, 0.070), 'Metallic': 0.25, 'Roughness': 0.33},
    'MattPlastic':     {'Matcap': 'GlossBlackPlastic', 'BaseColour': (0.044, 0.045, 0.050), 'Metallic': 0.00, 'Roughness': 0.47},
    'GripRubber':      {'Matcap': 'VulcanRubber',     'BaseColour': (0.052, 0.052, 0.056), 'Metallic': 0.00, 'Roughness': 0.86},
    'LensGlass':       {'Matcap': 'ClassAChrome',     'BaseColour': (0.021, 0.038, 0.062), 'Metallic': 0.20, 'Roughness': 0.045},
    'FresnelGlass':    {'Matcap': 'Ceramic',          'BaseColour': (0.880, 0.905, 0.930), 'Metallic': 0.00, 'Roughness': 0.12,
                        'Opacity': 0.42, 'DoubleSided': True, 'Emissive': (0.240, 0.222, 0.188)},
    'LampEmissive':    {'Matcap': 'Ceramic',          'BaseColour': (0.980, 0.962, 0.920), 'Metallic': 0.00, 'Roughness': 0.28,
                        'Emissive': (1.000, 0.934, 0.796)},
    'DiffusionCloth':  {'Matcap': 'RipstopNylon',     'BaseColour': (0.918, 0.926, 0.940), 'Metallic': 0.00, 'Roughness': 0.92,
                        'DoubleSided': True, 'Emissive': (0.120, 0.114, 0.100)},
    'SilverFabric':    {'Matcap': 'WovenFabric',      'BaseColour': (0.735, 0.748, 0.775), 'Metallic': 0.62, 'Roughness': 0.44,
                        'DoubleSided': True},
    'BlackFabric':     {'Matcap': 'VelvetSuede',      'BaseColour': (0.034, 0.034, 0.038), 'Metallic': 0.00, 'Roughness': 0.95,
                        'DoubleSided': True},
    'Plywood':         {'Matcap': 'CadClay',          'BaseColour': (0.576, 0.420, 0.238), 'Metallic': 0.00, 'Roughness': 0.72},
    'SignalRed':       {'Matcap': 'RedPlastic',       'BaseColour': (0.620, 0.062, 0.048), 'Metallic': 0.00, 'Roughness': 0.34},
    #-- the two anodised accents a current camera body is read by: lock levers, collars and eject paddles ----
    'AnodizedBlue':    {'Matcap': 'SteelBlue',        'BaseColour': (0.086, 0.228, 0.420), 'Metallic': 1.00, 'Roughness': 0.30},
    'MachinedAlloy':   {'Matcap': 'CncAluminium',     'BaseColour': (0.470, 0.482, 0.512), 'Metallic': 1.00, 'Roughness': 0.38},
    'ScreenPanel':     {'Matcap': 'GlossBlackPlastic', 'BaseColour': (0.058, 0.070, 0.090), 'Metallic': 0.00, 'Roughness': 0.09,
                        'Emissive': (0.085, 0.120, 0.165)},
    'TrussAluminium':  {'Matcap': 'CncAluminium',     'BaseColour': (0.700, 0.712, 0.735), 'Metallic': 1.00, 'Roughness': 0.40},
    'CableJacket':     {'Matcap': 'VulcanRubber',     'BaseColour': (0.038, 0.038, 0.042), 'Metallic': 0.00, 'Roughness': 0.78},
    'LampCeramic':     {'Matcap': 'Ceramic',          'BaseColour': (0.902, 0.886, 0.848), 'Metallic': 0.00, 'Roughness': 0.52},
    #-- architectural fixtures: powder coat rather than anodising, opal rather than fresnel glass ----------
    'PowderCoatBlack': {'Matcap': 'SatinPlastic',     'BaseColour': (0.055, 0.056, 0.060), 'Metallic': 0.00, 'Roughness': 0.68},
    'PowderCoatWhite': {'Matcap': 'Ceramic',          'BaseColour': (0.902, 0.906, 0.912), 'Metallic': 0.00, 'Roughness': 0.64},
    'PowderCoatGrey':  {'Matcap': 'SatinPlastic',     'BaseColour': (0.368, 0.376, 0.390), 'Metallic': 0.00, 'Roughness': 0.66},
    'CobaltBlue':      {'Matcap': 'BluePaint',        'BaseColour': (0.098, 0.158, 0.572), 'Metallic': 0.00, 'Roughness': 0.58},
    'GalvanisedSteel': {'Matcap': 'BrushedSteel',     'BaseColour': (0.600, 0.616, 0.640), 'Metallic': 1.00, 'Roughness': 0.54},
    'OpalDiffuser':    {'Matcap': 'Ceramic',          'BaseColour': (0.958, 0.952, 0.936), 'Metallic': 0.00, 'Roughness': 0.38,
                        'Emissive': (0.960, 0.904, 0.790)},
    #-- traffic cones: moulded PVC, recycled-rubber ballast and retroreflective sheeting -------------------
    'TrafficOrange':   {'Matcap': 'RedPlastic',       'BaseColour': (0.945, 0.268, 0.047), 'Metallic': 0.00, 'Roughness': 0.30},
    'FluoroLime':      {'Matcap': 'SatinPlastic',     'BaseColour': (0.545, 0.880, 0.090), 'Metallic': 0.00, 'Roughness': 0.40},
    'ConeRubber':      {'Matcap': 'VulcanRubber',     'BaseColour': (0.048, 0.048, 0.052), 'Metallic': 0.00, 'Roughness': 0.92},
    'ReflectiveTape':  {'Matcap': 'Ceramic',          'BaseColour': (0.905, 0.912, 0.918), 'Metallic': 0.00, 'Roughness': 0.52},
    'SignFace':        {'Matcap': 'Ceramic',          'BaseColour': (0.918, 0.922, 0.930), 'Metallic': 0.00, 'Roughness': 0.40},
    #-- intermodal containers: marine paint over corrugated steel, and the castings it is welded to --------
    'ContainerBlue':   {'Matcap': 'BluePaint',        'BaseColour': (0.055, 0.232, 0.418), 'Metallic': 0.25, 'Roughness': 0.60},
    'ContainerOxide':  {'Matcap': 'RedPlastic',       'BaseColour': (0.432, 0.148, 0.098), 'Metallic': 0.25, 'Roughness': 0.66},
    'ContainerGreen':  {'Matcap': 'SatinPlastic',     'BaseColour': (0.118, 0.268, 0.182), 'Metallic': 0.25, 'Roughness': 0.64},
    'ReeferSkin':      {'Matcap': 'SatinAluminium',   'BaseColour': (0.800, 0.812, 0.828), 'Metallic': 0.55, 'Roughness': 0.42},
    'WeatheredSteel':  {'Matcap': 'Gunmetal',         'BaseColour': (0.228, 0.216, 0.202), 'Metallic': 0.90, 'Roughness': 0.74},
    #-- robotics: the two livery coats every integrator paints an arm in, plus the hardware round them ----
    'RobotWhite':      {'Matcap': 'Ceramic',          'BaseColour': (0.872, 0.878, 0.886), 'Metallic': 0.10, 'Roughness': 0.42},
    'RobotYellow':     {'Matcap': 'SatinPlastic',     'BaseColour': (0.902, 0.648, 0.070), 'Metallic': 0.05, 'Roughness': 0.46},
    'RobotOrange':     {'Matcap': 'SatinPlastic',     'BaseColour': (0.880, 0.322, 0.055), 'Metallic': 0.05, 'Roughness': 0.46},
    'RobotGraphite':   {'Matcap': 'GunmetalAnodized', 'BaseColour': (0.112, 0.116, 0.124), 'Metallic': 0.80, 'Roughness': 0.44},
    'JointSeal':       {'Matcap': 'VulcanRubber',     'BaseColour': (0.072, 0.074, 0.080), 'Metallic': 0.00, 'Roughness': 0.88},
    'DressPack':       {'Matcap': 'Rubber',           'BaseColour': (0.102, 0.104, 0.112), 'Metallic': 0.00, 'Roughness': 0.80},
    'CopperElectrode': {'Matcap': 'Copper',           'BaseColour': (0.722, 0.398, 0.212), 'Metallic': 1.00, 'Roughness': 0.28},
    'WashBristle':     {'Matcap': 'RipstopNylon',     'BaseColour': (0.238, 0.482, 0.742), 'Metallic': 0.00, 'Roughness': 0.94,
                        'DoubleSided': True},
    'HazardStripe':    {'Matcap': 'SatinPlastic',     'BaseColour': (0.082, 0.084, 0.090), 'Metallic': 0.00, 'Roughness': 0.58},
    'SensorGlass':     {'Matcap': 'ClassAChrome',     'BaseColour': (0.028, 0.046, 0.072), 'Metallic': 0.30, 'Roughness': 0.06},
    'StatusLamp':      {'Matcap': 'Ceramic',          'BaseColour': (0.180, 0.880, 0.420), 'Metallic': 0.00, 'Roughness': 0.30,
                        'Emissive': (0.120, 0.760, 0.320)},
}


def Matcap(Key):
    return StudioFinishes[Key]['Matcap']
