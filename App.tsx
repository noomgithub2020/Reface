import { StatusBar } from 'expo-status-bar';
import { File, Paths } from 'expo-file-system';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  GestureResponderEvent,
  Image,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  View,
  ViewStyle
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type ChangeCategory = 'Shape' | 'Eyes' | 'Skin' | 'Lines' | 'Hair';

type FacialChange = {
  id: string;
  label: string;
  category: ChangeCategory;
  description: string;
  accent: string;
  subOptions?: ChangeSubOption[];
};

type ChangeSubOption = {
  id: string;
  label: string;
  description: string;
};

type SkinToneOption = {
  label: string;
  colors: string[];
};

type GeneratedPreviewResponse = {
  imageUri?: string;
  error?: string;
};

type FaceValidationResponse = {
  isHumanFace?: boolean;
  reason?: string;
  error?: string;
};

type AppAlertState = {
  title: string;
  message: string;
} | null;

type SaveablePreview = {
  id: string;
  label: string;
  uri: string;
};

type CropCandidate = {
  uri: string;
  width: number;
  height: number;
  mimeType: string;
};

type CropAdjustment = {
  x: number;
  y: number;
  width: number;
  height: number;
};

type CropHandle =
  | 'move'
  | 'pinch'
  | 'left'
  | 'right'
  | 'top'
  | 'bottom'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

const IMAGE_API_URL =
  process.env.EXPO_PUBLIC_IMAGE_API_URL ?? 'http://192.168.1.15:8787/api/preview';
const FACE_VALIDATION_API_URL =
  process.env.EXPO_PUBLIC_FACE_VALIDATION_API_URL ??
  IMAGE_API_URL.replace('/api/preview', '/api/validate-face');
const IMAGE_API_TIMEOUT_MS = 180000;

const facialChanges: FacialChange[] = [
  {
    id: 'smaller-nose',
    label: 'Smaller nose',
    category: 'Shape',
    description: 'Narrows the bridge and softens the nose tip in the preview.',
    accent: '#e76f51',
    subOptions: [
      {
        id: 'narrow-bridge',
        label: 'Narrow bridge',
        description: 'Make the nose bridge look slimmer from the front.'
      },
      {
        id: 'refine-tip',
        label: 'Refine tip',
        description: 'Make the nose tip look smaller and less bulbous.'
      },
      {
        id: 'narrow-nostrils',
        label: 'Narrow nostrils',
        description: 'Reduce nostril width and soften the nose base.'
      },
      {
        id: 'smooth-profile',
        label: 'Smooth bridge bump',
        description: 'Soften any visible hump or bump on the bridge.'
      },
      {
        id: 'balance-asymmetry',
        label: 'Improve symmetry',
        description: 'Balance small left-right differences in the nose.'
      }
    ]
  },
  {
    id: 'fuller-lips',
    label: 'Fuller lips',
    category: 'Shape',
    description: 'Adds a fuller lip shape while keeping the face natural.',
    accent: '#d1495b',
    subOptions: [
      {
        id: 'upper-lip-volume',
        label: 'Upper lip volume',
        description: 'Add volume mainly to the upper lip.'
      },
      {
        id: 'lower-lip-volume',
        label: 'Lower lip volume',
        description: 'Add volume mainly to the lower lip.'
      },
      {
        id: 'balanced-volume',
        label: 'Balanced volume',
        description: 'Add natural volume to both lips.'
      },
      {
        id: 'cupid-bow',
        label: "Cupid's bow",
        description: 'Define the center curve of the upper lip.'
      },
      {
        id: 'lip-border',
        label: 'Lip border',
        description: 'Sharpen the outer lip outline.'
      }
    ]
  },
  {
    id: 'foxy-eyes',
    label: 'Foxy eyes',
    category: 'Eyes',
    description: 'Lifts the outer eye area for a sharper eye shape.',
    accent: '#6d597a',
    subOptions: [
      {
        id: 'outer-corner-lift',
        label: 'Outer corner lift',
        description: 'Lift the outer eye corners upward.'
      },
      {
        id: 'almond-shape',
        label: 'Almond shape',
        description: 'Make the eye shape look longer and more almond-like.'
      },
      {
        id: 'subtle-upward-tilt',
        label: 'Subtle upward tilt',
        description: 'Add a soft upward eye tilt without a dramatic change.'
      },
      {
        id: 'outer-brow-tail',
        label: 'Lift brow tail',
        description: 'Lift the outside tail of the eyebrow to support the eye look.'
      }
    ]
  },
  {
    id: 'botox',
    label: 'Smoother forehead',
    category: 'Lines',
    description: 'Softens forehead lines for a Botox-style simulation.',
    accent: '#457b9d',
    subOptions: [
      {
        id: 'forehead-lines',
        label: 'Forehead lines',
        description: 'Soften horizontal forehead lines.'
      },
      {
        id: 'frown-lines',
        label: 'Frown lines',
        description: 'Soften vertical lines between the brows.'
      },
      {
        id: 'crows-feet',
        label: "Crow's feet",
        description: 'Soften fine lines near the outer eye corners.'
      },
      {
        id: 'bunny-lines',
        label: 'Bunny lines',
        description: 'Soften small lines on the nose bridge.'
      }
    ]
  },
  {
    id: 'skin-tone',
    label: 'Different skin tone',
    category: 'Skin',
    description: 'Tests warmer, cooler, lighter, or deeper skin tone direction.',
    accent: '#b07d62'
  },
  {
    id: 'jawline',
    label: 'Jawline slimming',
    category: 'Shape',
    description: 'Defines and slims the lower face outline.',
    accent: '#2a9d8f',
    subOptions: [
      {
        id: 'sharper-angle',
        label: 'Sharper angle',
        description: 'Define the jaw angle more clearly.'
      },
      {
        id: 'slim-lower-face',
        label: 'Slim lower face',
        description: 'Reduce lower-face width.'
      },
      {
        id: 'chin-jaw-transition',
        label: 'Clean chin line',
        description: 'Smooth the transition from chin to jaw.'
      }
    ]
  },
  {
    id: 'chin',
    label: 'Chin reshaping',
    category: 'Shape',
    description: 'Previews a softer or more projected chin shape.',
    accent: '#8ab17d',
    subOptions: [
      {
        id: 'softer-chin',
        label: 'Softer chin',
        description: 'Make the chin look softer and less square.'
      },
      {
        id: 'more-projection',
        label: 'More projection',
        description: 'Add a little forward chin balance.'
      },
      {
        id: 'narrower-chin',
        label: 'Narrower chin',
        description: 'Make the chin look slimmer.'
      }
    ]
  },
  {
    id: 'cheek-lift',
    label: 'Cheek lift',
    category: 'Shape',
    description: 'Adds a lifted cheek look around the mid-face.',
    accent: '#f4a261',
    subOptions: [
      {
        id: 'high-cheek-lift',
        label: 'High cheek lift',
        description: 'Lift the upper cheek area.'
      },
      {
        id: 'mid-face-lift',
        label: 'Mid-face lift',
        description: 'Lift the central cheek and under-eye area.'
      },
      {
        id: 'soft-cheekbone',
        label: 'Cheekbone definition',
        description: 'Add gentle cheekbone definition.'
      }
    ]
  },
  {
    id: 'cheek-filler',
    label: 'Cheek filler',
    category: 'Shape',
    description: 'Adds gentle cheek volume in the preview.',
    accent: '#e9c46a',
    subOptions: [
      {
        id: 'apple-cheek',
        label: 'Apple cheek volume',
        description: 'Add volume to the front cheek.'
      },
      {
        id: 'lateral-cheek',
        label: 'Side cheek volume',
        description: 'Add volume toward the outer cheek.'
      },
      {
        id: 'restore-contour',
        label: 'Restore contour',
        description: 'Restore soft cheek fullness.'
      }
    ]
  },
  {
    id: 'brow-lift',
    label: 'Brow lift',
    category: 'Eyes',
    description: 'Raises brow shape for a more lifted eye area.',
    accent: '#7b2cbf',
    subOptions: [
      {
        id: 'outer-brow-lift',
        label: 'Outer brow lift',
        description: 'Lift the brow tail.'
      },
      {
        id: 'full-brow-lift',
        label: 'Full brow lift',
        description: 'Raise the whole brow line.'
      },
      {
        id: 'brow-symmetry',
        label: 'Brow symmetry',
        description: 'Balance uneven brow height.'
      },
      {
        id: 'open-upper-lid',
        label: 'Open upper lid',
        description: 'Reduce the look of brow hooding over the upper eyelid.'
      }
    ]
  },
  {
    id: 'eyelid-crease',
    label: 'Eyelid crease',
    category: 'Eyes',
    description: 'Shows a clearer eyelid crease style.',
    accent: '#5a189a',
    subOptions: [
      {
        id: 'higher-crease',
        label: 'Higher crease',
        description: 'Place the crease slightly higher.'
      },
      {
        id: 'defined-crease',
        label: 'Defined crease',
        description: 'Make the crease clearer.'
      },
      {
        id: 'reduce-hooding',
        label: 'Reduce hooding',
        description: 'Open the upper eyelid area.'
      }
    ]
  },
  {
    id: 'under-eye',
    label: 'Under-eye brightening',
    category: 'Skin',
    description: 'Brightens the under-eye area and softens shadows.',
    accent: '#118ab2',
    subOptions: [
      {
        id: 'brighten-shadows',
        label: 'Brighten shadows',
        description: 'Lighten dark under-eye shadows.'
      },
      {
        id: 'fill-hollows',
        label: 'Fill hollows',
        description: 'Soften hollow tear-trough shadows.'
      },
      {
        id: 'reduce-puffiness',
        label: 'Reduce puffiness',
        description: 'Reduce the look of under-eye bags.'
      }
    ]
  },
  {
    id: 'smile-lines',
    label: 'Smile line reduction',
    category: 'Lines',
    description: 'Softens lines around the mouth and cheeks.',
    accent: '#06d6a0',
    subOptions: [
      {
        id: 'nasolabial-softening',
        label: 'Nose-to-mouth folds',
        description: 'Soften folds from the nose to mouth corners.'
      },
      {
        id: 'mouth-corner-lift',
        label: 'Mouth corners',
        description: 'Soften downturn at the mouth corners.'
      },
      {
        id: 'cheek-crease',
        label: 'Cheek creases',
        description: 'Soften creases beside the mouth.'
      }
    ]
  },
  {
    id: 'face-slimming',
    label: 'Face slimming',
    category: 'Shape',
    description: 'Narrows the overall face contour in a subtle way.',
    accent: '#264653',
    subOptions: [
      {
        id: 'slim-cheeks',
        label: 'Slim cheeks',
        description: 'Reduce cheek width.'
      },
      {
        id: 'soft-v-line',
        label: 'Soft V-line',
        description: 'Create a softer V-shaped lower face.'
      },
      {
        id: 'reduce-fullness',
        label: 'Reduce fullness',
        description: 'Reduce general lower-face fullness.'
      }
    ]
  },
  {
    id: 'skin-smoothing',
    label: 'Skin smoothing',
    category: 'Skin',
    description: 'Evens texture while keeping normal skin detail.',
    accent: '#ef476f',
    subOptions: [
      {
        id: 'smooth-texture',
        label: 'Smooth texture',
        description: 'Even rough skin texture.'
      },
      {
        id: 'minimize-pores',
        label: 'Minimize pores',
        description: 'Make visible pores look smaller.'
      },
      {
        id: 'healthy-glow',
        label: 'Healthy glow',
        description: 'Add a clearer glow while keeping skin realistic.'
      }
    ]
  },
  {
    id: 'acne-scar',
    label: 'Acne or scar reduction',
    category: 'Skin',
    description: 'Reduces visible marks in a simulation preview.',
    accent: '#00afb9',
    subOptions: [
      {
        id: 'acne-marks',
        label: 'Acne marks',
        description: 'Fade red or brown acne marks.'
      },
      {
        id: 'pitted-scars',
        label: 'Pitted scars',
        description: 'Soften uneven pitted scar texture.'
      },
      {
        id: 'dark-spots',
        label: 'Dark spots',
        description: 'Reduce spot-like discoloration.'
      }
    ]
  },
  {
    id: 'eyebrow-shape',
    label: 'Eyebrow shape',
    category: 'Hair',
    description: 'Tests straighter, softer, or higher brow shapes.',
    accent: '#8338ec',
    subOptions: [
      {
        id: 'straight-brow',
        label: 'Straight brow',
        description: 'Preview a straighter brow style.'
      },
      {
        id: 'soft-arch',
        label: 'Soft arch',
        description: 'Preview a softer brow arch.'
      },
      {
        id: 'high-arch',
        label: 'Higher arch',
        description: 'Preview a higher arch.'
      },
      {
        id: 'fuller-brow',
        label: 'Fuller brow',
        description: 'Add more brow density.'
      }
    ]
  },
  {
    id: 'hairline',
    label: 'Hairline adjustment',
    category: 'Hair',
    description: 'Previews a subtle hairline balance change.',
    accent: '#3a5a40',
    subOptions: [
      {
        id: 'lower-hairline',
        label: 'Lower hairline',
        description: 'Preview a slightly lower front hairline.'
      },
      {
        id: 'fill-temples',
        label: 'Fill temples',
        description: 'Fill sparse temple corners.'
      },
      {
        id: 'soft-baby-hair',
        label: 'Soft baby hair',
        description: 'Add soft front hairline detail.'
      }
    ]
  },
  {
    id: 'nose-bridge',
    label: 'Nose bridge refinement',
    category: 'Shape',
    description: 'Refines the nose bridge for a straighter, more balanced profile.',
    accent: '#bc6c25'
  },
  {
    id: 'nose-tip',
    label: 'Nose tip refinement',
    category: 'Shape',
    description: 'Softens or defines the nose tip while keeping the face natural.',
    accent: '#dda15e'
  },
  {
    id: 'nostril-narrowing',
    label: 'Nostril narrowing',
    category: 'Shape',
    description: 'Previews a narrower nostril width and softer nose base.',
    accent: '#a44a3f'
  },
  {
    id: 'chin-projection',
    label: 'Chin projection',
    category: 'Shape',
    description: 'Adds a slightly stronger chin profile and lower-face balance.',
    accent: '#606c38'
  },
  {
    id: 'lip-lift',
    label: 'Lip lift',
    category: 'Shape',
    description: 'Shortens the upper-lip distance and shows more upper-lip shape.',
    accent: '#c9184a'
  },
  {
    id: 'mid-face-lift',
    label: 'Mid-face lift',
    category: 'Shape',
    description: 'Lifts the center face area for a fresher cheek and under-eye look.',
    accent: '#f77f00'
  },
  {
    id: 'double-chin',
    label: 'Double chin reduction',
    category: 'Shape',
    description: 'Reduces fullness under the chin and sharpens the neck transition.',
    accent: '#386641'
  },
  {
    id: 'neck-lift',
    label: 'Neck lift preview',
    category: 'Shape',
    description: 'Shows a firmer neck and cleaner jaw-to-neck contour.',
    accent: '#4d908e'
  },
  {
    id: 'brow-asymmetry',
    label: 'Brow asymmetry correction',
    category: 'Eyes',
    description: 'Balances uneven brow height for a more symmetrical eye area.',
    accent: '#9d4edd'
  },
  {
    id: 'upper-eyelid-lift',
    label: 'Upper eyelid lift',
    category: 'Eyes',
    description: 'Reduces heavy upper-lid appearance for a more open eye look.',
    accent: '#7209b7'
  },
  {
    id: 'lower-eye-bag',
    label: 'Lower eye bag reduction',
    category: 'Eyes',
    description: 'Softens under-eye bags and puffiness in the preview.',
    accent: '#4361ee'
  },
  {
    id: 'under-eye-filler',
    label: 'Under-eye hollow filler',
    category: 'Eyes',
    description: 'Adds gentle volume under the eyes to reduce hollow shadows.',
    accent: '#4895ef'
  },
  {
    id: 'crows-feet',
    label: "Crow's feet softening",
    category: 'Eyes',
    description: 'Softens fine lines around the outer corners of the eyes.',
    accent: '#3f37c9'
  },
  {
    id: 'pore-refinement',
    label: 'Pore refinement',
    category: 'Skin',
    description: 'Makes visible pores look smaller while keeping realistic skin texture.',
    accent: '#2ec4b6'
  },
  {
    id: 'texture-smoothing',
    label: 'Texture smoothing',
    category: 'Skin',
    description: 'Evens rough texture and gives the skin a smoother finish.',
    accent: '#00b4d8'
  },
  {
    id: 'hyperpigmentation',
    label: 'Hyperpigmentation reduction',
    category: 'Skin',
    description: 'Reduces uneven dark patches and discoloration in the preview.',
    accent: '#9c6644'
  },
  {
    id: 'age-spots',
    label: 'Age spot reduction',
    category: 'Skin',
    description: 'Softens visible age spots and sun spots.',
    accent: '#7f5539'
  },
  {
    id: 'redness',
    label: 'Redness reduction',
    category: 'Skin',
    description: 'Calms visible redness for a more even skin appearance.',
    accent: '#e63946'
  },
  {
    id: 'chemical-peel-glow',
    label: 'Chemical peel glow',
    category: 'Skin',
    description: 'Adds a brighter, freshly resurfaced skin glow.',
    accent: '#ffb703'
  },
  {
    id: 'laser-resurfacing',
    label: 'Laser resurfacing look',
    category: 'Skin',
    description: 'Previews smoother, more even skin after resurfacing-style treatment.',
    accent: '#219ebc'
  },
  {
    id: 'microneedling',
    label: 'Microneedling texture',
    category: 'Skin',
    description: 'Improves the look of acne marks, fine texture, and dull skin.',
    accent: '#06d6a0'
  },
  {
    id: 'skin-tightening',
    label: 'Skin tightening look',
    category: 'Skin',
    description: 'Shows a subtly firmer face and less loose-looking skin.',
    accent: '#43aa8b'
  },
  {
    id: 'frown-lines',
    label: 'Frown line reduction',
    category: 'Lines',
    description: 'Softens vertical lines between the brows.',
    accent: '#577590'
  },
  {
    id: 'nasolabial-fold',
    label: 'Nasolabial fold softening',
    category: 'Lines',
    description: 'Softens deeper folds from the nose to the mouth corners.',
    accent: '#277da1'
  },
  {
    id: 'marionette-lines',
    label: 'Marionette line softening',
    category: 'Lines',
    description: 'Softens downward lines from the mouth corners toward the chin.',
    accent: '#4d908e'
  },
  {
    id: 'lip-lines',
    label: 'Lip line softening',
    category: 'Lines',
    description: 'Softens fine lines around the lips.',
    accent: '#b5179e'
  },
  {
    id: 'chin-dimpling',
    label: 'Chin dimpling softening',
    category: 'Lines',
    description: 'Smooths orange-peel texture or dimpling on the chin.',
    accent: '#7b2cbf'
  },
  {
    id: 'neck-bands',
    label: 'Neck band softening',
    category: 'Lines',
    description: 'Softens vertical neck bands for a smoother neck look.',
    accent: '#118ab2'
  },
  {
    id: 'necklace-lines',
    label: 'Necklace line reduction',
    category: 'Lines',
    description: 'Softens horizontal lines around the neck.',
    accent: '#073b4c'
  },
  {
    id: 'fuller-brows',
    label: 'Fuller eyebrows',
    category: 'Hair',
    description: 'Adds a fuller brow density while keeping the brow shape realistic.',
    accent: '#6f1d1b'
  },
  {
    id: 'straight-brows',
    label: 'Straighter brows',
    category: 'Hair',
    description: 'Previews a straighter, softer brow style.',
    accent: '#99582a'
  },
  {
    id: 'higher-arch-brows',
    label: 'Higher arch brows',
    category: 'Hair',
    description: 'Adds a higher brow arch and more lifted brow expression.',
    accent: '#bb9457'
  },
  {
    id: 'temple-hairline-fill',
    label: 'Temple hairline fill',
    category: 'Hair',
    description: 'Fills sparse temple areas for a softer hairline frame.',
    accent: '#432818'
  },
  {
    id: 'hairline-lowering',
    label: 'Hairline lowering look',
    category: 'Hair',
    description: 'Previews a lower forehead hairline balance.',
    accent: '#583101'
  },
  {
    id: 'baby-hair',
    label: 'Baby hair line',
    category: 'Hair',
    description: 'Adds soft baby hairs around the front hairline.',
    accent: '#3c2f2f'
  },
  {
    id: 'hair-density',
    label: 'Hair density preview',
    category: 'Hair',
    description: 'Adds a fuller-looking hair density around visible sparse areas.',
    accent: '#283618'
  }
];

const strengths = [25, 50, 75, 100];
const CROPPED_FACE_ASPECT_RATIO = 4 / 5;
const INITIAL_CROP_RECT: CropAdjustment = {
  x: 5,
  y: 5,
  width: 90,
  height: 90
};
const changeCategories: Array<'All' | ChangeCategory> = ['All', 'Shape', 'Eyes', 'Skin', 'Lines', 'Hair'];
const skinToneOptions: SkinToneOption[] = [
  {
    label: 'Pale shade',
    colors: ['#fbefe5', '#f5ddd6', '#efd0bf', '#e8bdab', '#dca28f']
  },
  {
    label: 'Light shade',
    colors: ['#efc8ad', '#e4b18f', '#d99b75', '#c98454', '#ad6b42']
  },
  {
    label: 'Tan shade',
    colors: ['#c18a58', '#aa7145', '#935b36', '#7c452b', '#64321f']
  },
  {
    label: 'Dark shade',
    colors: ['#8a5a3d', '#70422e', '#573021', '#3e2319', '#251814']
  }
];

export default function App() {
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState('image/jpeg');
  const [generatedImageUri, setGeneratedImageUri] = useState<string | null>(null);
  const [changePreviewUris, setChangePreviewUris] = useState<Record<string, string>>({});
  const [changePreviewErrors, setChangePreviewErrors] = useState<Record<string, string>>({});
  const [zoomImageUri, setZoomImageUri] = useState<string | null>(null);
  const [cropCandidate, setCropCandidate] = useState<CropCandidate | null>(null);
  const [cropAdjustment, setCropAdjustment] = useState<CropAdjustment>(INITIAL_CROP_RECT);
  const [isCroppingImage, setIsCroppingImage] = useState(false);
  const [isSaveModalVisible, setIsSaveModalVisible] = useState(false);
  const [selectedSaveIds, setSelectedSaveIds] = useState<string[]>([]);
  const [isSavingToGallery, setIsSavingToGallery] = useState(false);
  const [footerActionNotice, setFooterActionNotice] = useState<string | null>(null);
  const [isUploadPromptVisible, setIsUploadPromptVisible] = useState(false);
  const [appAlert, setAppAlert] = useState<AppAlertState>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeDetailChangeId, setActiveDetailChangeId] = useState<string | null>(null);
  const [selectedSubOptions, setSelectedSubOptions] = useState<Record<string, string[]>>({});
  const [changeSearchQuery, setChangeSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<'All' | ChangeCategory>('All');
  const [selectedSkinToneIndex, setSelectedSkinToneIndex] = useState(3);
  const [strength, setStrength] = useState(100);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPreviewReady, setIsPreviewReady] = useState(false);
  const footerActionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (footerActionTimer.current) {
        clearTimeout(footerActionTimer.current);
      }
    };
  }, []);
  const hasImage = Boolean(imageUri);

  const selectedChanges = useMemo(
    () => facialChanges.filter((item) => selectedIds.includes(item.id)),
    [selectedIds]
  );
  const saveablePreviews = useMemo(() => {
    const previews: SaveablePreview[] = [];

    if (generatedImageUri && isPreviewReady) {
      previews.push({
        id: 'combined',
        label: 'After',
        uri: generatedImageUri
      });
    }

    selectedChanges.forEach((change) => {
      const uri = changePreviewUris[change.id];

      if (uri) {
        previews.push({
          id: change.id,
          label: change.label,
          uri
        });
      }
    });

    return previews;
  }, [changePreviewUris, generatedImageUri, isPreviewReady, selectedChanges]);
  const filteredChanges = useMemo(() => {
    const normalizedQuery = changeSearchQuery.trim().toLowerCase();

    return facialChanges.filter((item) => {
      const matchesCategory = activeCategory === 'All' || item.category === activeCategory;
      const matchesSearch =
        normalizedQuery.length === 0 ||
        item.label.toLowerCase().includes(normalizedQuery) ||
        item.description.toLowerCase().includes(normalizedQuery) ||
        item.category.toLowerCase().includes(normalizedQuery);

      return matchesCategory && matchesSearch;
    });
  }, [activeCategory, changeSearchQuery]);
  const primaryChange = selectedChanges[0] ?? facialChanges[0];
  const selectedSkinToneLabel = skinToneOptions[selectedSkinToneIndex].label;
  const selectedSummary =
    selectedChanges.length === 0
      ? 'No facial changes selected'
      : getChangeSummaryLabels(
          selectedChanges,
          selectedSkinToneLabel,
          selectedSubOptions
        ).join(', ');

  const showFooterActionNotice = (message: string) => {
    if (footerActionTimer.current) {
      clearTimeout(footerActionTimer.current);
    }

    setFooterActionNotice(message);
    footerActionTimer.current = setTimeout(() => {
      setFooterActionNotice(null);
    }, 2200);
  };

  const showUploadFirstPrompt = () => {
    setIsUploadPromptVisible(true);
  };

  const showAppAlert = (title: string, message: string) => {
    setAppAlert({ title, message });
  };

  const startCropFlow = (asset: ImagePicker.ImagePickerAsset) => {
    setCropAdjustment(INITIAL_CROP_RECT);
    setCropCandidate({
      uri: asset.uri,
      width: asset.width,
      height: asset.height,
      mimeType: asset.mimeType ?? 'image/jpeg'
    });
  };

  const applyCropCandidate = async () => {
    if (!cropCandidate) {
      return;
    }

    setIsCroppingImage(true);

    try {
      const crop = getAdjustedCrop(
        cropCandidate.width,
        cropCandidate.height,
        CROPPED_FACE_ASPECT_RATIO,
        cropAdjustment
      );
      const result = await manipulateAsync(
        cropCandidate.uri,
        [{ crop }],
        {
          compress: 0.9,
          format: SaveFormat.JPEG
        }
      );
      const imageBase64 = await readImageAsBase64(result.uri);
      const validation = await requestFaceValidation(imageBase64, 'image/jpeg');

      if (!validation.isHumanFace) {
        setCropCandidate(null);
        showAppAlert(
          'Human face image needed',
          validation.reason || 'Please upload a clear photo that shows a human face.'
        );
        return;
      }

      setImageUri(result.uri);
      setImageMimeType('image/jpeg');
      setGeneratedImageUri(null);
      setChangePreviewUris({});
      setChangePreviewErrors({});
      setIsGenerating(false);
      setIsPreviewReady(false);
      setCropCandidate(null);
    } catch (error) {
      showAppAlert(
        'Could not use image',
        error instanceof Error ? error.message : 'Unknown image validation error.'
      );
    } finally {
      setIsCroppingImage(false);
    }
  };

  const rotateCropCandidate = async () => {
    if (!cropCandidate || isCroppingImage) {
      return;
    }

    setIsCroppingImage(true);

    try {
      const result = await manipulateAsync(
        cropCandidate.uri,
        [{ rotate: 90 }],
        {
          compress: 0.95,
          format: SaveFormat.JPEG
        }
      );

      setCropCandidate({
        uri: result.uri,
        width: result.width,
        height: result.height,
        mimeType: 'image/jpeg'
      });
      setCropAdjustment(INITIAL_CROP_RECT);
    } catch (error) {
      showAppAlert(
        'Could not rotate image',
        error instanceof Error ? error.message : 'Unknown rotate error.'
      );
    } finally {
      setIsCroppingImage(false);
    }
  };

  const chooseImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      showAppAlert('Permission needed', 'Please allow photo access to choose a face image.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      allowsEditing: false,
      mediaTypes: ['images'],
      quality: 0.9
    });

    if (!result.canceled) {
      startCropFlow(result.assets[0]);
    }
  };

  const takePhoto = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();

    if (!permission.granted) {
      showAppAlert('Permission needed', 'Please allow camera access to take a face image.');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: false,
      mediaTypes: ['images'],
      quality: 0.9
    });

    if (!result.canceled) {
      startCropFlow(result.assets[0]);
    }
  };

  const generatePreview = async () => {
    if (!imageUri) {
      showAppAlert('Add a face image first', 'Upload or take a photo before generating a preview.');
      return;
    }

    if (selectedChanges.length === 0) {
      showAppAlert('Select at least one change', 'Choose one or more facial changes first.');
      return;
    }

    setIsGenerating(true);
    setIsPreviewReady(false);
    setGeneratedImageUri(null);
    setChangePreviewUris({});
    setChangePreviewErrors({});

    try {
      const imageBase64 = await readImageAsBase64(imageUri);
      const combinedImageUri = await requestOpenAiPreview(
        imageBase64,
        imageMimeType,
        getChangePromptLabels(selectedChanges, selectedSkinToneLabel, selectedSubOptions),
        strength
      );

      setGeneratedImageUri(combinedImageUri);
      setIsPreviewReady(true);

      for (const change of selectedChanges) {
        try {
          const singleChangeUri =
            selectedChanges.length === 1
              ? combinedImageUri
              : await requestOpenAiPreview(
                  imageBase64,
                  imageMimeType,
                  getChangePromptLabels([change], selectedSkinToneLabel, selectedSubOptions),
                  strength
                );

          setChangePreviewUris((currentUris) => ({
            ...currentUris,
            [change.id]: singleChangeUri
          }));
        } catch (error) {
          console.warn(`Could not generate ${change.label} preview`, error);
          setChangePreviewUris((currentUris) => ({
            ...currentUris,
            [change.id]: imageUri
          }));
        }
      }
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'AbortError'
          ? 'The image request timed out. Try fewer changes or a smaller photo.'
          : error instanceof Error
            ? error.message
            : 'Unknown generation error.';

      showAppAlert(
        'Could not generate preview',
        message
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const openSaveModal = () => {
    if (saveablePreviews.length === 0) {
      showFooterActionNotice('Save tapped. Generate an after image first.');
      showAppAlert('No preview yet', 'Generate a preview before saving.');
      return;
    }

    showFooterActionNotice('Save tapped. Choose after images to save.');
    setSelectedSaveIds(saveablePreviews.map((item) => item.id));
    setIsSaveModalVisible(true);
  };

  const saveSelectedPreviews = async () => {
    const selectedPreviews = saveablePreviews.filter((item) => selectedSaveIds.includes(item.id));

    if (selectedPreviews.length === 0) {
      showAppAlert('Select images', 'Choose at least one after image to save.');
      return;
    }

    if (Platform.OS === 'web') {
      showAppAlert('Preview ready', 'Saving to gallery is available on iOS and Android.');
      return;
    }

    setIsSavingToGallery(true);

    try {
      if (Platform.OS === 'ios') {
        const permission = await MediaLibrary.requestPermissionsAsync(true, ['photo']);

        if (!permission.granted) {
          showAppAlert('Permission needed', 'Please allow photo saving to keep this preview.');
          return;
        }
      }

      for (const preview of selectedPreviews) {
        const saveUri = await getSaveableFileUri(preview.uri, preview.id);
        await MediaLibrary.saveToLibraryAsync(saveUri);
      }

      setIsSaveModalVisible(false);
      showFooterActionNotice(`${selectedPreviews.length} image${selectedPreviews.length === 1 ? '' : 's'} saved.`);
      showAppAlert(
        'Saved',
        `${selectedPreviews.length} after image${selectedPreviews.length === 1 ? '' : 's'} saved to your photo library.`
      );
    } catch (error) {
      showAppAlert(
        'Could not save',
        error instanceof Error ? error.message : 'Unknown saving error.'
      );
    } finally {
      setIsSavingToGallery(false);
    }
  };

  const resetImage = () => {
    setImageUri(null);
    setGeneratedImageUri(null);
    setChangePreviewUris({});
    setChangePreviewErrors({});
    setSelectedIds([]);
    setActiveDetailChangeId(null);
    setSelectedSubOptions({});
    setSelectedSaveIds([]);
    setIsSaveModalVisible(false);
    setChangeSearchQuery('');
    setActiveCategory('All');
    setIsGenerating(false);
    setIsPreviewReady(false);
    showFooterActionNotice('Reset tapped. Everything is cleared.');
  };

  const toggleFacialChange = (id: string) => {
    const isAlreadySelected = selectedIds.includes(id);

    if (isAlreadySelected) {
      const nextSelectedIds = selectedIds.filter((currentId) => currentId !== id);

      setSelectedIds(nextSelectedIds);
      setActiveDetailChangeId((currentActiveId) =>
        currentActiveId === id ? nextSelectedIds[0] ?? null : currentActiveId
      );
      setSelectedSubOptions((currentOptions) => {
        const nextOptions = { ...currentOptions };
        delete nextOptions[id];
        return nextOptions;
      });
    } else {
      setSelectedIds([...selectedIds, id]);
      setActiveDetailChangeId(id);
    }

    setGeneratedImageUri(null);
    setChangePreviewUris({});
    setChangePreviewErrors({});
    setIsPreviewReady(false);
  };

  const toggleSubOption = (changeId: string, optionId: string) => {
    setSelectedSubOptions((currentOptions) => {
      const currentChangeOptions = currentOptions[changeId] ?? [];
      const nextChangeOptions = currentChangeOptions.includes(optionId)
        ? currentChangeOptions.filter((currentOptionId) => currentOptionId !== optionId)
        : [...currentChangeOptions, optionId];
      const nextOptions = { ...currentOptions };

      if (nextChangeOptions.length === 0) {
        delete nextOptions[changeId];
      } else {
        nextOptions[changeId] = nextChangeOptions;
      }

      return nextOptions;
    });
    setGeneratedImageUri(null);
    setChangePreviewUris({});
    setChangePreviewErrors({});
    setIsPreviewReady(false);
  };

  const selectSkinToneTarget = (toneIndex: number) => {
    if (!selectedIds.includes('skin-tone')) {
      return;
    }

    setSelectedSkinToneIndex(toneIndex);
    setGeneratedImageUri(null);
    setChangePreviewUris({});
    setChangePreviewErrors({});
    setIsPreviewReady(false);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.appShell}>
          <BrandHeader />

          <View style={styles.studioCard}>
            <View style={styles.studioHeader}>
              <View>
                <Text style={styles.eyebrow}>Reface Studio</Text>
              </View>
            </View>

            <View style={styles.uploadStrip}>
              <Pressable style={styles.primaryButton} onPress={chooseImage}>
                <Text style={styles.primaryButtonText}>Upload</Text>
              </Pressable>
              <Pressable style={styles.secondaryButton} onPress={takePhoto}>
                <Text style={styles.secondaryButtonText}>Camera</Text>
              </Pressable>
            </View>

            <View style={styles.previewGrid}>
              <ImageSlot
                title="Before"
                imageUri={imageUri}
                onZoom={setZoomImageUri}
                onPickImage={chooseImage}
              />
              <ImageSlot
                title="After"
                imageUri={imageUri}
                generatedImageUri={generatedImageUri}
                isAfter
                isGenerating={isGenerating}
                isPreviewReady={isPreviewReady}
                accent={primaryChange.accent}
                selectedChanges={selectedChanges}
                strength={strength}
                onZoom={setZoomImageUri}
                onPickImage={chooseImage}
                onNeedImage={showUploadFirstPrompt}
              />
            </View>

            <Text style={styles.previewStatusText}>
              {isGenerating
                ? 'Refacing'
                : isPreviewReady
                  ? `Ready. ${selectedChanges.length} change${
                      selectedChanges.length === 1 ? '' : 's'
                    } applied at ${strength}% intensity.`
                  : imageUri
                    ? `Selected: ${selectedSummary}`
                    : 'Add a face photo to begin.'}
            </Text>
          </View>

          {imageUri && isPreviewReady && selectedChanges.length > 0 ? (
            <View style={styles.thumbnailSection}>
              <Text style={styles.thumbnailTitle}>Selected change previews</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.thumbnailRow}
              >
                {selectedChanges.map((change) => (
                  <ChangeThumbnail
                    key={change.id}
                    imageUri={changePreviewUris[change.id] ?? imageUri}
                    change={change}
                    isLoading={isGenerating && !changePreviewUris[change.id]}
                    error={changePreviewErrors[change.id]}
                    onZoom={setZoomImageUri}
                  />
                ))}
              </ScrollView>
            </View>
          ) : null}

          <View style={styles.changeDock}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionHeaderText}>
                <Text style={styles.sectionTitle}>Choose changes</Text>
                <Text style={styles.helperText}>Select as many as you want.</Text>
              </View>
              <Pressable
                disabled={!hasImage}
                style={[styles.clearButton, !hasImage && styles.clearButtonDisabled]}
                onPress={() => {
                  setSelectedIds([]);
                  setActiveDetailChangeId(null);
                  setSelectedSubOptions({});
                  setGeneratedImageUri(null);
                  setChangePreviewUris({});
                  setChangePreviewErrors({});
                  setIsPreviewReady(false);
                }}
              >
                <Text style={styles.clearButtonText}>Clear</Text>
              </Pressable>
            </View>
            <ChangeSearchControls
              query={changeSearchQuery}
              activeCategory={activeCategory}
              disabled={!hasImage}
              onQueryChange={setChangeSearchQuery}
              onCategoryChange={setActiveCategory}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.changeRail}
            >
              {filteredChanges.map((item) => {
                const selected = selectedIds.includes(item.id);
                const active = activeDetailChangeId === item.id;

                return (
                  <Pressable
                    key={item.id}
                    disabled={!hasImage}
                    onPress={() => toggleFacialChange(item.id)}
                    style={[
                      styles.changeChip,
                      !hasImage && styles.changeChipDisabled,
                      selected && {
                        borderColor: item.accent,
                        backgroundColor: `${item.accent}18`
                      },
                      active && {
                        borderColor: item.accent,
                        borderWidth: 2
                      }
                    ]}
                  >
                    <View style={[styles.changeDot, { backgroundColor: item.accent }]} />
                    <Text style={[styles.changeLabel, selected && { color: item.accent }]}>
                      {item.label}
                    </Text>
                    <Text style={styles.changeCategory}>{item.category}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            {filteredChanges.length === 0 ? (
              <Text style={styles.emptyFilterText}>No matching changes found.</Text>
            ) : null}
            <SelectedChangeDetails
              selectedChanges={selectedChanges}
              activeDetailChangeId={activeDetailChangeId}
              selectedSubOptions={selectedSubOptions}
              selectedSkinToneIndex={selectedSkinToneIndex}
              disabled={!hasImage}
              onToggleSubOption={toggleSubOption}
              onSelectSkinTone={selectSkinToneTarget}
            />
            <SelectedChangesSummary selectedChanges={selectedChanges} />
            <Pressable
              disabled={!hasImage || isGenerating}
              style={[
                styles.generateButton,
                (!hasImage || isGenerating) && styles.generateButtonDisabled
              ]}
              onPress={generatePreview}
            >
              {isGenerating ? <ActivityIndicator color="#ffffff" /> : null}
              <Text style={styles.generateButtonText}>
                {isGenerating ? 'Refacing' : 'Generate preview'}
              </Text>
            </Pressable>
            {!hasImage ? <LockedInteractionOverlay onPress={showUploadFirstPrompt} /> : null}
          </View>

          <View style={styles.controlRow}>
            <View style={styles.intensityPanel}>
              <Text style={styles.sectionTitle}>Intensity</Text>
              <View style={styles.strengthRow}>
                {strengths.map((value) => {
                  const selected = value === strength;

                  return (
                    <Pressable
                      key={value}
                      disabled={!hasImage}
                      onPress={() => {
                        setStrength(value);
                        setGeneratedImageUri(null);
                        setChangePreviewUris({});
                        setChangePreviewErrors({});
                        setIsPreviewReady(false);
                      }}
                      style={[
                        styles.strengthButton,
                        selected && styles.strengthButtonSelected,
                        !hasImage && styles.strengthButtonDisabled
                      ]}
                    >
                      <Text
                        style={[
                          styles.strengthButtonText,
                          selected && styles.strengthButtonTextSelected
                        ]}
                      >
                        {value}%
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            {!hasImage ? <LockedInteractionOverlay onPress={showUploadFirstPrompt} /> : null}
          </View>

          <View style={styles.footerActions}>
            <View style={styles.footerSecondary}>
              <Pressable
                android_ripple={{ color: '#6f625b' }}
                disabled={!hasImage}
                style={({ pressed }) => [
                  styles.footerButton,
                  styles.saveFooterButton,
                  !hasImage && styles.footerButtonDisabled,
                  pressed && styles.saveFooterButtonPressed
                ]}
                onPress={openSaveModal}
              >
                <Text style={[styles.footerButtonText, styles.saveFooterButtonText]}>
                  Save after images
                </Text>
              </Pressable>
              <Pressable
                android_ripple={{ color: '#efc9c1' }}
                disabled={!hasImage}
                style={({ pressed }) => [
                  styles.footerButton,
                  styles.resetFooterButton,
                  !hasImage && styles.footerButtonDisabled,
                  pressed && styles.resetFooterButtonPressed
                ]}
                onPress={resetImage}
              >
                <Text style={[styles.footerButtonText, styles.resetFooterButtonText]}>
                  Reset all
                </Text>
              </Pressable>
            </View>
            {footerActionNotice ? (
              <View style={styles.footerActionNotice}>
                <Text style={styles.footerActionNoticeText}>{footerActionNotice}</Text>
              </View>
            ) : null}
            {!hasImage ? <LockedInteractionOverlay onPress={showUploadFirstPrompt} /> : null}
          </View>

          <Text style={styles.privacyText}>
          Face images should stay private. Do not store or share photos unless the user clearly
          agrees.
          </Text>
        </View>
      </ScrollView>
      <CropImageModal
        candidate={cropCandidate}
        adjustment={cropAdjustment}
        isWorking={isCroppingImage}
        onApply={applyCropCandidate}
        onAdjustmentChange={setCropAdjustment}
        onRotate={rotateCropCandidate}
        onCancel={() => setCropCandidate(null)}
      />
      <ImageZoomModal imageUri={zoomImageUri} onClose={() => setZoomImageUri(null)} />
      <UploadFirstModal
        visible={isUploadPromptVisible}
        onClose={() => setIsUploadPromptVisible(false)}
        onUpload={() => {
          setIsUploadPromptVisible(false);
          chooseImage();
        }}
        onCamera={() => {
          setIsUploadPromptVisible(false);
          takePhoto();
        }}
      />
      <AppAlertModal
        alert={appAlert}
        onClose={() => setAppAlert(null)}
      />
      <SaveSelectionModal
        visible={isSaveModalVisible}
        previews={saveablePreviews}
        selectedIds={selectedSaveIds}
        isSaving={isSavingToGallery}
        onToggle={(id) => {
          setSelectedSaveIds((currentIds) =>
            currentIds.includes(id)
              ? currentIds.filter((currentId) => currentId !== id)
              : [...currentIds, id]
          );
        }}
        onClose={() => setIsSaveModalVisible(false)}
        onSave={saveSelectedPreviews}
      />
    </SafeAreaView>
  );
}

type ImageSlotProps = {
  title: string;
  imageUri: string | null;
  generatedImageUri?: string | null;
  isAfter?: boolean;
  isGenerating?: boolean;
  isPreviewReady?: boolean;
  accent?: string;
  selectedChanges?: FacialChange[];
  strength?: number;
  onZoom?: (uri: string) => void;
  onPickImage?: () => void;
  onNeedImage?: () => void;
};

function BrandHeader() {
  return (
    <View style={styles.brandHeader}>
      <RefaceLogo />
      <View style={styles.brandTextWrap}>
        <Text style={styles.appName}>Reface</Text>
        <Text style={styles.appTagline}>Beauty preview studio</Text>
      </View>
    </View>
  );
}

function RefaceLogo({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.logoMark, style]}>
      <View style={styles.logoMaskBack}>
        <View style={styles.logoMaskEyeLeft} />
        <View style={styles.logoMaskEyeRight} />
        <View style={styles.logoMaskSmileBack} />
      </View>
      <View style={styles.logoMaskFront}>
        <View style={styles.logoMaskEyeLeft} />
        <View style={styles.logoMaskEyeRight} />
        <View style={styles.logoMaskSmileFront} />
      </View>
      <View style={styles.logoMaskBridge} />
    </View>
  );
}

function LockedInteractionOverlay({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityLabel="Upload a face image first"
      style={styles.lockedInteractionOverlay}
      onPress={onPress}
    />
  );
}

type UploadFirstModalProps = {
  visible: boolean;
  onClose: () => void;
  onUpload: () => void;
  onCamera: () => void;
};

function UploadFirstModal({
  visible,
  onClose,
  onUpload,
  onCamera
}: UploadFirstModalProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.uploadPromptBackdrop}>
        <View style={styles.uploadPromptCard}>
          <RefaceLogo style={styles.uploadPromptLogo} />
          <Text style={styles.uploadPromptTitle}>Upload a face image first</Text>
          <Text style={styles.uploadPromptText}>
            Add a clear human face photo before choosing changes or generating a preview.
          </Text>
          <View style={styles.uploadPromptActions}>
            <Pressable style={styles.uploadPromptPrimary} onPress={onUpload}>
              <Text style={styles.uploadPromptPrimaryText}>Upload</Text>
            </Pressable>
            <Pressable style={styles.uploadPromptSecondary} onPress={onCamera}>
              <Text style={styles.uploadPromptSecondaryText}>Camera</Text>
            </Pressable>
          </View>
          <Pressable style={styles.uploadPromptClose} onPress={onClose}>
            <Text style={styles.uploadPromptCloseText}>Close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

type AppAlertModalProps = {
  alert: AppAlertState;
  onClose: () => void;
};

function AppAlertModal({ alert, onClose }: AppAlertModalProps) {
  return (
    <Modal visible={Boolean(alert)} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.appAlertBackdrop}>
        <View style={styles.appAlertCard}>
          <RefaceLogo style={styles.appAlertLogo} />
          <Text style={styles.appAlertTitle}>{alert?.title}</Text>
          <Text style={styles.appAlertMessage}>{alert?.message}</Text>
          <Pressable style={styles.appAlertButton} onPress={onClose}>
            <Text style={styles.appAlertButtonText}>OK</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

type ChangeSearchControlsProps = {
  query: string;
  activeCategory: 'All' | ChangeCategory;
  disabled?: boolean;
  onQueryChange: (query: string) => void;
  onCategoryChange: (category: 'All' | ChangeCategory) => void;
};

function ChangeSearchControls({
  query,
  activeCategory,
  disabled = false,
  onQueryChange,
  onCategoryChange
}: ChangeSearchControlsProps) {
  return (
    <View style={styles.changeSearchArea}>
      <View style={[styles.changeSearchHeader, disabled && styles.changeSearchHeaderDisabled]}>
        <TextInput
          value={query}
          editable={!disabled}
          onChangeText={(nextQuery) => {
            if (!disabled) {
              onQueryChange(nextQuery);
            }
          }}
          placeholder="Search changes"
          placeholderTextColor="#9a918b"
          style={[styles.changeSearchInput, disabled && styles.changeSearchInputDisabled]}
        />
        {query.length > 0 && !disabled ? (
          <Pressable
            disabled={disabled}
            style={styles.searchClearButton}
            onPress={() => onQueryChange('')}
          >
            <Text style={styles.searchClearText}>Clear</Text>
          </Pressable>
        ) : null}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.changeFilterContent}
      >
        {changeCategories.map((category) => {
          const selected = activeCategory === category;

          return (
            <Pressable
              key={category}
              disabled={disabled}
              style={[
                styles.changeFilterChip,
                selected && styles.changeFilterChipSelected,
                disabled && styles.changeFilterChipDisabled
              ]}
              onPress={() => onCategoryChange(category)}
            >
              <Text
                style={[
                  styles.changeFilterText,
                  selected && styles.changeFilterTextSelected
                ]}
              >
                {category}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

type SelectedChangesSummaryProps = {
  selectedChanges: FacialChange[];
};

function SelectedChangesSummary({ selectedChanges }: SelectedChangesSummaryProps) {
  if (selectedChanges.length === 0) {
    return (
      <View style={styles.selectedSummaryPanel}>
        <Text style={styles.selectedSummaryTitle}>Selected changes</Text>
        <Text style={styles.selectedSummaryEmpty}>No changes selected.</Text>
      </View>
    );
  }

  return (
    <View style={styles.selectedSummaryPanel}>
      <Text style={styles.selectedSummaryTitle}>
        Selected changes ({selectedChanges.length})
      </Text>
      <View style={styles.selectedSummaryChips}>
        {selectedChanges.map((change) => (
          <View
            key={change.id}
            style={[
              styles.selectedSummaryChip,
              {
                borderColor: change.accent,
                backgroundColor: `${change.accent}16`
              }
            ]}
          >
            <Text style={[styles.selectedSummaryChipText, { color: change.accent }]}>
              {change.label}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

type SelectedChangeDetailsProps = {
  selectedChanges: FacialChange[];
  activeDetailChangeId: string | null;
  selectedSubOptions: Record<string, string[]>;
  selectedSkinToneIndex: number;
  disabled?: boolean;
  onToggleSubOption: (changeId: string, optionId: string) => void;
  onSelectSkinTone: (toneIndex: number) => void;
};

function SelectedChangeDetails({
  selectedChanges,
  activeDetailChangeId,
  selectedSubOptions,
  selectedSkinToneIndex,
  disabled = false,
  onToggleSubOption,
  onSelectSkinTone
}: SelectedChangeDetailsProps) {
  const activeChange = selectedChanges.find((change) => change.id === activeDetailChangeId);

  if (!activeChange) {
    return null;
  }

  if (activeChange.id === 'skin-tone') {
    return (
      <View style={styles.detailSection}>
        <Text style={styles.detailSectionTitle}>Detail choices</Text>
        <SkinTonePanel
          selectedToneIndex={selectedSkinToneIndex}
          disabled={disabled}
          onSelectTone={onSelectSkinTone}
        />
      </View>
    );
  }

  if (!activeChange.subOptions || activeChange.subOptions.length === 0) {
    return null;
  }

  return (
    <View style={styles.detailSection}>
      <Text style={styles.detailSectionTitle}>Detail choices</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.detailCardRow}
      >
        <View
          style={[
            styles.detailPanel,
            {
              borderColor: activeChange.accent,
              backgroundColor: `${activeChange.accent}10`
            }
          ]}
        >
          <View style={styles.detailHeader}>
            <View style={[styles.detailAccent, { backgroundColor: activeChange.accent }]} />
            <Text style={styles.detailTitle}>{activeChange.label}</Text>
            <View style={[styles.detailActiveBadge, { backgroundColor: activeChange.accent }]}>
              <Text style={styles.detailActiveBadgeText}>Active</Text>
            </View>
          </View>
          <View style={styles.detailChipWrap}>
            {activeChange.subOptions.map((option) => {
              const selected = (selectedSubOptions[activeChange.id] ?? []).includes(option.id);

              return (
                <Pressable
                  key={option.id}
                  disabled={disabled}
                  style={[
                    styles.detailChip,
                    disabled && styles.detailChipDisabled,
                    selected && {
                      borderColor: activeChange.accent,
                      backgroundColor: `${activeChange.accent}18`
                    }
                  ]}
                  onPress={() => onToggleSubOption(activeChange.id, option.id)}
                >
                  <Text
                    style={[
                      styles.detailChipText,
                      selected && { color: activeChange.accent }
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

type SkinTonePanelProps = {
  selectedToneIndex: number;
  disabled?: boolean;
  onSelectTone: (toneIndex: number) => void;
};

function SkinTonePanel({
  selectedToneIndex,
  disabled = false,
  onSelectTone
}: SkinTonePanelProps) {
  return (
    <View style={[styles.detailPanel, styles.skinTonePanel]}>
      <View style={styles.skinToneRow}>
        {skinToneOptions.map((option, index) => (
          <ToneSwatch
            key={option.label}
            colors={option.colors}
            label={option.label}
            selected={selectedToneIndex === index}
            disabled={disabled}
            onPress={() => {
              onSelectTone(index);
            }}
          />
        ))}
      </View>
    </View>
  );
}

type ToneSwatchProps = {
  colors: string[];
  label: string;
  selected?: boolean;
  disabled?: boolean;
  onPress?: () => void;
};

function ToneSwatch({
  colors,
  label,
  selected = false,
  disabled = false,
  onPress
}: ToneSwatchProps) {
  return (
    <Pressable
      accessibilityLabel={label}
      disabled={disabled}
      style={[
        styles.toneSwatch,
        selected && !disabled && styles.toneSwatchSelected,
        disabled && styles.toneSwatchDisabled
      ]}
      onPress={onPress}
    >
      <View style={styles.toneShadeStrip}>
        {colors.map((color) => (
          <View key={color} style={[styles.tonePatch, { backgroundColor: color }]} />
        ))}
      </View>
      {selected && !disabled ? (
        <View style={styles.toneActiveIcon}>
          <Text style={styles.toneActiveIconText}>✓</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function ImageSlot({
  title,
  imageUri,
  generatedImageUri = null,
  isAfter = false,
  isGenerating = false,
  isPreviewReady = false,
  accent = '#d1495b',
  selectedChanges = [],
  strength = 50,
  onZoom,
  onPickImage,
  onNeedImage
}: ImageSlotProps) {
  const showGenerated = isAfter && isPreviewReady;
  const displayUri = isAfter
    ? showGenerated && generatedImageUri
      ? generatedImageUri
      : null
    : imageUri;

  return (
    <View style={styles.imageSlot}>
      <Text style={styles.imageSlotTitle}>{title}</Text>
      <Pressable
        style={styles.imageFrame}
        onPress={() => {
          if (displayUri) {
            onZoom?.(displayUri);
            return;
          }

          if (isAfter) {
            if (!imageUri) {
              onNeedImage?.();
            }
            return;
          }

          onPickImage?.();
        }}
      >
        {displayUri ? (
          <>
            <Image
              source={{ uri: displayUri }}
              style={styles.faceImage}
            />
            {isAfter && isGenerating ? (
              <View style={styles.generatingOverlay}>
                <ActivityIndicator color="#ffffff" />
                <Text style={styles.generatingText}>Refacing</Text>
              </View>
            ) : null}
            {showGenerated && !generatedImageUri ? (
              <View
                style={[
                  styles.cleanPreviewTint,
                  { backgroundColor: `${accent}${getTintAlpha(strength, true)}` }
                ]}
              />
            ) : null}
          </>
        ) : (
          <View style={styles.emptyState}>
            {!isAfter ? (
              <Text style={styles.emptyStateSubtext}>Tap to upload</Text>
            ) : null}
          </View>
        )}
      </Pressable>
    </View>
  );
}

type ChangeThumbnailProps = {
  imageUri: string;
  change: FacialChange;
  isLoading?: boolean;
  error?: string;
  onZoom?: (uri: string) => void;
};

function ChangeThumbnail({
  imageUri,
  change,
  isLoading = false,
  error,
  onZoom
}: ChangeThumbnailProps) {
  const hasError = Boolean(error);

  return (
    <View style={styles.thumbnailCard}>
      <Pressable
        disabled={isLoading || hasError}
        style={styles.thumbnailFrame}
        onPress={() => onZoom?.(imageUri)}
      >
        <Image
          source={{ uri: imageUri }}
          style={styles.thumbnailImage}
        />
        {isLoading ? (
          <View style={styles.thumbnailLoadingOverlay}>
            <ActivityIndicator color="#ffffff" />
            <Text style={styles.thumbnailLoadingText}>Refacing</Text>
          </View>
        ) : null}
        {hasError ? (
          <View style={styles.thumbnailErrorOverlay}>
            <Text style={styles.thumbnailErrorText}>Could not generate</Text>
          </View>
        ) : null}
      </Pressable>
      <Text style={styles.thumbnailLabel} numberOfLines={2}>
        {change.label}
      </Text>
    </View>
  );
}

type ImageZoomModalProps = {
  imageUri: string | null;
  onClose: () => void;
};

type CropImageModalProps = {
  candidate: CropCandidate | null;
  adjustment: CropAdjustment;
  isWorking: boolean;
  onApply: () => void;
  onAdjustmentChange: React.Dispatch<React.SetStateAction<CropAdjustment>>;
  onRotate: () => void;
  onCancel: () => void;
};

function CropImageModal({
  candidate,
  adjustment,
  isWorking,
  onApply,
  onAdjustmentChange,
  onRotate,
  onCancel
}: CropImageModalProps) {
  const cropAdjustmentRef = useRef(adjustment);
  const cropStartRect = useRef(adjustment);
  const cropActiveHandle = useRef<CropHandle>('move');
  const cropPinchStartDistance = useRef(1);
  const cropPreviewLayoutRef = useRef({
    height: 1,
    width: 1
  });

  useEffect(() => {
    cropAdjustmentRef.current = adjustment;
  }, [adjustment]);

  const cropFrameResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponderCapture: () => true,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: (event) => {
          cropStartRect.current = cropAdjustmentRef.current;
          cropPinchStartDistance.current = getCropTouchDistance(event);

          if (event.nativeEvent.touches.length >= 2) {
            cropActiveHandle.current = 'pinch';
            return;
          }

          cropActiveHandle.current = getCropHandleFromLocalPoint(
            event.nativeEvent.locationX,
            event.nativeEvent.locationY,
            cropAdjustmentRef.current,
            cropPreviewLayoutRef.current
          );
        },
        onPanResponderMove: (event, gesture) => {
          if (event.nativeEvent.touches.length >= 2 || cropActiveHandle.current === 'pinch') {
            cropActiveHandle.current = 'pinch';
            const nextDistance = getCropTouchDistance(event);
            const scale = nextDistance / Math.max(1, cropPinchStartDistance.current);

            onAdjustmentChange(getPinchedCropRect(cropStartRect.current, scale));
            return;
          }

          onAdjustmentChange(
            getNextCropRect(
              cropStartRect.current,
              cropActiveHandle.current,
              gesture.dx,
              gesture.dy,
              cropPreviewLayoutRef.current
            )
          );
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: () => {
          cropStartRect.current = cropAdjustmentRef.current;
        },
        onPanResponderTerminate: () => {
          cropStartRect.current = cropAdjustmentRef.current;
        }
      }),
    [onAdjustmentChange]
  );

  return (
    <Modal visible={Boolean(candidate)} transparent animationType="slide" onRequestClose={onCancel}>
      <View style={styles.cropModalBackdrop}>
        <View style={styles.cropModalCard}>
          <View style={styles.cropModalHeader}>
            <View>
              <Text style={styles.cropModalTitle}>Frame face image</Text>
            </View>
          </View>

          <View
            style={styles.cropPreviewFrame}
            onLayout={(event) => {
              cropPreviewLayoutRef.current = {
                height: event.nativeEvent.layout.height,
                width: event.nativeEvent.layout.width
              };
            }}
            {...cropFrameResponder.panHandlers}
          >
            {candidate ? (
              <Image
                source={{ uri: candidate.uri }}
                style={styles.cropPreviewImage}
              />
            ) : null}
            <View
              pointerEvents="none"
              style={[
                styles.cropGuide,
                {
                  height: `${adjustment.height}%`,
                  left: `${adjustment.x}%`,
                  top: `${adjustment.y}%`,
                  width: `${adjustment.width}%`
                }
              ]}
            >
              <View pointerEvents="none" style={styles.cropFrameLines}>
                <View style={[styles.cropFrameLine, styles.cropFrameLineTop]} />
                <View style={[styles.cropFrameLine, styles.cropFrameLineRight]} />
                <View style={[styles.cropFrameLine, styles.cropFrameLineBottom]} />
                <View style={[styles.cropFrameLine, styles.cropFrameLineLeft]} />
              </View>
              <View pointerEvents="none" style={[styles.cropEdgeHandle, styles.cropEdgeHandleTop]} />
              <View pointerEvents="none" style={[styles.cropEdgeHandle, styles.cropEdgeHandleRight]} />
              <View pointerEvents="none" style={[styles.cropEdgeHandle, styles.cropEdgeHandleBottom]} />
              <View pointerEvents="none" style={[styles.cropEdgeHandle, styles.cropEdgeHandleLeft]} />
              <View pointerEvents="none" style={[styles.cropCornerHandle, styles.cropCornerTopLeft]} />
              <View pointerEvents="none" style={[styles.cropCornerHandle, styles.cropCornerTopRight]} />
              <View pointerEvents="none" style={[styles.cropCornerHandle, styles.cropCornerBottomLeft]} />
              <View pointerEvents="none" style={[styles.cropCornerHandle, styles.cropCornerBottomRight]} />
            </View>
          </View>

          <View style={styles.cropActionRow}>
            <Pressable
              disabled={isWorking}
              style={({ pressed }) => [
                styles.cropIconButton,
                styles.cropCancelButton,
                pressed && styles.cropIconButtonPressed
              ]}
              onPress={onCancel}
            >
              <Text style={styles.cropCancelIcon}>x</Text>
            </Pressable>
            <Pressable
              disabled={isWorking}
              style={({ pressed }) => [
                styles.cropIconButton,
                styles.cropRotateButton,
                pressed && styles.cropIconButtonPressed
              ]}
              onPress={onRotate}
            >
              <Text style={styles.cropRotateIcon}>↻</Text>
            </Pressable>
            <Pressable
              disabled={isWorking}
              style={({ pressed }) => [
                styles.cropIconButton,
                styles.cropApplyButton,
                pressed && styles.cropIconButtonPressed
              ]}
              onPress={onApply}
            >
              {isWorking ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.cropApplyIcon}>✓</Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

type SaveSelectionModalProps = {
  visible: boolean;
  previews: SaveablePreview[];
  selectedIds: string[];
  isSaving: boolean;
  onToggle: (id: string) => void;
  onClose: () => void;
  onSave: () => void;
};

function SaveSelectionModal({
  visible,
  previews,
  selectedIds,
  isSaving,
  onToggle,
  onClose,
  onSave
}: SaveSelectionModalProps) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.saveModalBackdrop}>
        <View style={styles.saveModalCard}>
          <View style={styles.saveModalHeader}>
            <View style={styles.saveModalTitleWrap}>
              <Text style={styles.saveModalTitle}>Save after images</Text>
              <Text style={styles.saveModalSubtitle}>Select one or more previews.</Text>
            </View>
            <Pressable style={styles.saveModalCloseButton} onPress={onClose}>
              <Text style={styles.saveModalCloseText}>Close</Text>
            </Pressable>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.savePreviewRow}
          >
            {previews.map((preview) => {
              const selected = selectedIds.includes(preview.id);

              return (
                <Pressable
                  key={preview.id}
                  style={[
                    styles.savePreviewCard,
                    selected && styles.savePreviewCardSelected
                  ]}
                  onPress={() => onToggle(preview.id)}
                >
                  <Image source={{ uri: preview.uri }} style={styles.savePreviewImage} />
                  <View style={styles.savePreviewFooter}>
                    <View style={[styles.saveCheck, selected && styles.saveCheckSelected]}>
                      <Text style={styles.saveCheckText}>{selected ? 'OK' : ''}</Text>
                    </View>
                    <Text style={styles.savePreviewLabel} numberOfLines={2}>
                      {preview.label}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>

          <Pressable
            disabled={isSaving}
            style={({ pressed }) => [
              styles.saveConfirmButton,
              pressed && styles.footerButtonPressed,
              isSaving && styles.generateButtonDisabled
            ]}
            onPress={onSave}
          >
            {isSaving ? <ActivityIndicator color="#ffffff" /> : null}
            <Text style={styles.saveConfirmText}>
              {isSaving ? 'Saving...' : `Save ${selectedIds.length} selected`}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function ImageZoomModal({ imageUri, onClose }: ImageZoomModalProps) {
  const [zoomLevel, setZoomLevel] = useState(1);
  const currentZoom = useRef(1);
  const pinchStartDistance = useRef<number | null>(null);
  const pinchStartZoom = useRef(1);

  useEffect(() => {
    if (imageUri) {
      setZoomLevel(1);
      currentZoom.current = 1;
      pinchStartDistance.current = null;
      pinchStartZoom.current = 1;
    }
  }, [imageUri]);

  useEffect(() => {
    currentZoom.current = zoomLevel;
  }, [zoomLevel]);

  const pinchResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponderCapture: () => true,
        onPanResponderGrant: (event) => {
          beginPinch(event, pinchStartDistance, pinchStartZoom, currentZoom);
        },
        onPanResponderMove: (event) => {
          updatePinch(event, pinchStartDistance, pinchStartZoom, currentZoom, setZoomLevel);
        },
        onPanResponderRelease: () => {
          pinchStartDistance.current = null;
          pinchStartZoom.current = currentZoom.current;
        },
        onPanResponderTerminate: () => {
          pinchStartDistance.current = null;
          pinchStartZoom.current = currentZoom.current;
        },
        onPanResponderTerminationRequest: () => true
      }),
    []
  );

  return (
    <Modal visible={Boolean(imageUri)} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.zoomBackdrop}>
        <View style={styles.zoomToolbar}>
          <Pressable style={styles.zoomCloseButton} onPress={onClose}>
            <Text style={styles.zoomCloseText}>Close</Text>
          </Pressable>
        </View>
        <View
          collapsable={false}
          style={styles.zoomGestureSurface}
          onTouchStart={(event) => beginPinch(event, pinchStartDistance, pinchStartZoom, currentZoom)}
          onTouchMove={(event) =>
            updatePinch(event, pinchStartDistance, pinchStartZoom, currentZoom, setZoomLevel)
          }
          onTouchEnd={() => {
            pinchStartDistance.current = null;
            pinchStartZoom.current = currentZoom.current;
          }}
          {...pinchResponder.panHandlers}
        >
          {imageUri ? (
            <Image
              source={{ uri: imageUri }}
              style={[
                styles.zoomImage,
                {
                  transform: [{ scale: zoomLevel }]
                }
              ]}
            />
          ) : null}
          <Text pointerEvents="none" style={styles.zoomHint}>Pinch with two fingers to zoom</Text>
        </View>
      </View>
    </Modal>
  );
}

function getTouchDistance(event: GestureResponderEvent) {
  const touches = event.nativeEvent.touches;

  if (touches.length < 2) {
    return null;
  }

  const [firstTouch, secondTouch] = touches;
  const horizontal = firstTouch.pageX - secondTouch.pageX;
  const vertical = firstTouch.pageY - secondTouch.pageY;

  return Math.sqrt(horizontal * horizontal + vertical * vertical);
}

function beginPinch(
  event: GestureResponderEvent,
  pinchStartDistance: React.MutableRefObject<number | null>,
  pinchStartZoom: React.MutableRefObject<number>,
  currentZoom: React.MutableRefObject<number>
) {
  const distance = getTouchDistance(event);

  if (distance) {
    pinchStartDistance.current = distance;
    pinchStartZoom.current = currentZoom.current;
  }
}

function updatePinch(
  event: GestureResponderEvent,
  pinchStartDistance: React.MutableRefObject<number | null>,
  pinchStartZoom: React.MutableRefObject<number>,
  currentZoom: React.MutableRefObject<number>,
  setZoomLevel: React.Dispatch<React.SetStateAction<number>>
) {
  const distance = getTouchDistance(event);

  if (!distance) {
    return;
  }

  if (!pinchStartDistance.current) {
    pinchStartDistance.current = distance;
    pinchStartZoom.current = currentZoom.current;
    return;
  }

  const nextZoom = pinchStartZoom.current * (distance / pinchStartDistance.current);
  setZoomLevel(Math.max(1, Math.min(nextZoom, 4)));
}

async function readImageAsBase64(uri: string) {
  if (uri.startsWith('data:')) {
    return uri.split(',')[1] ?? '';
  }

  if (Platform.OS === 'web') {
    const response = await fetch(uri);
    const blob = await response.blob();

    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = String(reader.result ?? '');
        resolve(result.split(',')[1] ?? '');
      };
      reader.onerror = () => reject(new Error('Could not read image file.'));
      reader.readAsDataURL(blob);
    });
  }

  return await new File(uri).base64();
}

async function requestOpenAiPreview(
  imageBase64: string,
  mimeType: string,
  changes: string[],
  strength: number
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), IMAGE_API_TIMEOUT_MS);
  const response = await fetch(IMAGE_API_URL, {
    method: 'POST',
    signal: controller.signal,
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      imageBase64,
      mimeType,
      changes,
      strength
    })
  }).finally(() => clearTimeout(timeout));

  const payload = (await response.json()) as GeneratedPreviewResponse;

  if (!response.ok || !payload.imageUri) {
    throw new Error(payload.error ?? 'OpenAI preview generation failed.');
  }

  return payload.imageUri;
}

async function requestFaceValidation(imageBase64: string, mimeType: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), IMAGE_API_TIMEOUT_MS);
  const response = await fetch(FACE_VALIDATION_API_URL, {
    method: 'POST',
    signal: controller.signal,
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      imageBase64,
      mimeType
    })
  }).finally(() => clearTimeout(timeout));

  const payload = (await response.json()) as FaceValidationResponse;

  if (!response.ok) {
    throw new Error(payload.error ?? 'Face image validation failed.');
  }

  return {
    isHumanFace: Boolean(payload.isHumanFace),
    reason: payload.reason
  };
}

async function getSaveableFileUri(uri: string, id: string) {
  if (!uri.startsWith('data:')) {
    return uri;
  }

  const [, base64 = ''] = uri.split(',');
  const file = new File(
    Paths.cache,
    `reface-${id}-${Date.now()}-${Math.round(Math.random() * 100000)}.png`
  );

  file.create({ overwrite: true, intermediates: true });
  file.write(base64, { encoding: 'base64' });

  return file.uri;
}

function getAdjustedCrop(
  width: number,
  height: number,
  targetAspectRatio: number,
  adjustment: CropAdjustment
) {
  const baseCrop = getCenteredCrop(width, height, targetAspectRatio);
  const cropWidth = Math.max(1, Math.round(baseCrop.width * (adjustment.width / 100)));
  const cropHeight = Math.max(1, Math.round(baseCrop.height * (adjustment.height / 100)));
  const maxOriginX = Math.max(0, width - cropWidth);
  const maxOriginY = Math.max(0, height - cropHeight);
  const originX = maxOriginX * (adjustment.x / Math.max(1, 100 - adjustment.width));
  const originY = maxOriginY * (adjustment.y / Math.max(1, 100 - adjustment.height));

  return {
    originX: Math.round(Math.max(0, Math.min(originX, maxOriginX))),
    originY: Math.round(Math.max(0, Math.min(originY, maxOriginY))),
    width: cropWidth,
    height: cropHeight
  };
}

function getNextCropRect(
  startRect: CropAdjustment,
  handle: CropHandle,
  dragX: number,
  dragY: number,
  preview: { height: number; width: number }
) {
  const deltaX = (dragX / Math.max(1, preview.width)) * 100;
  const deltaY = (dragY / Math.max(1, preview.height)) * 100;
  let nextRect = { ...startRect };

  if (handle === 'move') {
    return normalizeCropRect({
      ...nextRect,
      x: startRect.x + deltaX,
      y: startRect.y + deltaY
    });
  }

  if (handle.includes('left')) {
    nextRect = {
      ...nextRect,
      x: startRect.x + deltaX,
      width: startRect.width - deltaX
    };
  }

  if (handle.includes('right')) {
    nextRect = {
      ...nextRect,
      width: startRect.width + deltaX
    };
  }

  if (handle.includes('top')) {
    nextRect = {
      ...nextRect,
      y: startRect.y + deltaY,
      height: startRect.height - deltaY
    };
  }

  if (handle.includes('bottom')) {
    nextRect = {
      ...nextRect,
      height: startRect.height + deltaY
    };
  }

  return normalizeCropRect(nextRect);
}

function getPinchedCropRect(startRect: CropAdjustment, scale: number) {
  const nextWidth = startRect.width * scale;
  const nextHeight = startRect.height * scale;
  const centerX = startRect.x + startRect.width / 2;
  const centerY = startRect.y + startRect.height / 2;

  return normalizeCropRect({
    height: nextHeight,
    width: nextWidth,
    x: centerX - nextWidth / 2,
    y: centerY - nextHeight / 2
  });
}

function getCropTouchDistance(event: GestureResponderEvent) {
  const [firstTouch, secondTouch] = event.nativeEvent.touches;

  if (!firstTouch || !secondTouch) {
    return 1;
  }

  return Math.hypot(
    secondTouch.pageX - firstTouch.pageX,
    secondTouch.pageY - firstTouch.pageY
  );
}

function getCropHandleFromLocalPoint(
  localX: number,
  localY: number,
  rect: CropAdjustment,
  preview: { height: number; width: number }
): CropHandle {
  const left = (rect.x / 100) * preview.width;
  const right = ((rect.x + rect.width) / 100) * preview.width;
  const top = (rect.y / 100) * preview.height;
  const bottom = ((rect.y + rect.height) / 100) * preview.height;
  const hitSize = 80;
  const nearLeft = Math.abs(localX - left) <= hitSize;
  const nearRight = Math.abs(localX - right) <= hitSize;
  const nearTop = Math.abs(localY - top) <= hitSize;
  const nearBottom = Math.abs(localY - bottom) <= hitSize;

  if (nearLeft && nearTop) {
    return 'top-left';
  }

  if (nearRight && nearTop) {
    return 'top-right';
  }

  if (nearLeft && nearBottom) {
    return 'bottom-left';
  }

  if (nearRight && nearBottom) {
    return 'bottom-right';
  }

  if (nearLeft) {
    return 'left';
  }

  if (nearRight) {
    return 'right';
  }

  if (nearTop) {
    return 'top';
  }

  if (nearBottom) {
    return 'bottom';
  }

  return 'move';
}

function normalizeCropRect(rect: CropAdjustment) {
  const minSize = 24;
  const maxWidth = 100 - Math.max(0, rect.x);
  const maxHeight = 100 - Math.max(0, rect.y);
  const width = Math.max(minSize, Math.min(rect.width, maxWidth));
  const height = Math.max(minSize, Math.min(rect.height, maxHeight));

  return {
    x: Math.max(0, Math.min(rect.x, 100 - width)),
    y: Math.max(0, Math.min(rect.y, 100 - height)),
    width,
    height
  };
}

function getCenteredCrop(width: number, height: number, targetAspectRatio: number) {
  const sourceAspectRatio = width / height;

  if (sourceAspectRatio > targetAspectRatio) {
    const cropWidth = height * targetAspectRatio;

    return {
      originX: Math.round((width - cropWidth) / 2),
      originY: 0,
      width: Math.round(cropWidth),
      height
    };
  }

  const cropHeight = width / targetAspectRatio;

  return {
    originX: 0,
    originY: Math.round((height - cropHeight) / 2),
    width,
    height: Math.round(cropHeight)
  };
}

function getChangeSummaryLabels(
  changes: FacialChange[],
  selectedSkinToneLabel: string,
  selectedSubOptions: Record<string, string[]>
) {
  return changes.map((change) => {
    if (change.id === 'skin-tone') {
      return `Different skin tone: ${selectedSkinToneLabel}`;
    }

    const selectedOptionLabels = getPromptOptions(change, selectedSubOptions, false)
      .map((option) => option.label);

    if (selectedOptionLabels && selectedOptionLabels.length > 0) {
      return `${change.label}: ${selectedOptionLabels.join(', ')}`;
    }

    return change.label;
  });
}

function getChangePromptLabels(
  changes: FacialChange[],
  selectedSkinToneLabel: string,
  selectedSubOptions: Record<string, string[]>
) {
  return changes.map((change) => {
    if (change.id === 'skin-tone') {
      return [
        `Different skin tone: change the visible face skin tone toward ${selectedSkinToneLabel}.`,
        'Keep facial identity, lighting direction, shadows, hair, clothes, glasses, and background unchanged.',
        'Do not add a colored overlay; recolor skin realistically.'
      ].join(' ');
    }

    const promptOptions = getPromptOptions(change, selectedSubOptions, true);
    const optionInstructions = promptOptions.map(
      (option) => `${option.label}: ${option.description}`
    );

    return [
      `${change.label}: ${change.description}`,
      optionInstructions.length > 0
        ? `Apply these detail targets: ${optionInstructions.join('; ')}.`
        : '',
      getExtraPromptInstruction(change.id)
    ]
      .filter(Boolean)
      .join(' ');
  });
}

function getPromptOptions(
  change: FacialChange,
  selectedSubOptions: Record<string, string[]>,
  includeDefaultOptions: boolean
) {
  const options = change.subOptions ?? [];
  const selectedOptionIds = selectedSubOptions[change.id] ?? [];

  if (selectedOptionIds.length > 0) {
    return options.filter((option) => selectedOptionIds.includes(option.id));
  }

  return includeDefaultOptions ? options : [];
}

function getExtraPromptInstruction(changeId: string) {
  const instructions: Record<string, string> = {
    'skin-smoothing':
      'Make the skin visibly clearer by reducing rough texture and visible pores, but keep natural skin detail so it does not look like a blur filter.',
    'acne-scar':
      'Visibly reduce acne, acne marks, scars, dark spots, and uneven marks on the face. Do not change face shape.',
    'pore-refinement':
      'Make visible pores smaller and cleaner while preserving realistic texture.',
    'texture-smoothing':
      'Reduce rough surface texture and uneven patches without creating plastic-looking skin.',
    hyperpigmentation:
      'Reduce uneven dark patches and discoloration on the face while preserving lighting.',
    'age-spots':
      'Reduce sun spots and age spots on the face while keeping the same skin tone family.',
    redness:
      'Reduce visible redness and blotchy skin areas while keeping natural color variation.',
    'chemical-peel-glow':
      'Add a brighter post-treatment glow without washing out the face.',
    'laser-resurfacing':
      'Make the skin visibly smoother and more even, like a resurfacing preview, without changing identity.',
    microneedling:
      'Improve acne marks, fine texture, and dullness while keeping realistic pores.',
    botox:
      'Reduce dynamic wrinkles only in the requested line areas. Keep expression natural.',
    'smile-lines':
      'Soften mouth-side lines visibly, but keep the smile and mouth identity natural.',
    'frown-lines':
      'Soften vertical lines between the eyebrows without changing eye identity.',
    'nasolabial-fold':
      'Soften nose-to-mouth folds without changing the nose or mouth position.',
    'marionette-lines':
      'Soften downward lines from mouth corners toward the chin.',
    'lip-lines':
      'Soften fine lines around the lips without changing lip color unless requested.',
    'chin-dimpling':
      'Smooth orange-peel chin texture while preserving chin shape unless another chin change is selected.',
    'neck-bands':
      'Soften vertical neck bands while preserving natural neck anatomy.',
    'necklace-lines':
      'Soften horizontal neck lines while preserving realistic skin.'
  };

  return instructions[changeId] ?? '';
}

function getTintAlpha(strength: number, subtle = false) {
  if (subtle) {
    if (strength >= 100) {
      return '44';
    }

    if (strength >= 75) {
      return '38';
    }

    if (strength >= 50) {
      return '2c';
    }

    return '20';
  }

  if (strength >= 100) {
    return '66';
  }

  if (strength >= 75) {
    return '52';
  }

  if (strength >= 50) {
    return '42';
  }

  return '32';
}

function getPreviewImageStyle(selectedChanges: FacialChange[], strength: number) {
  const selectedIds = selectedChanges.map((change) => change.id);
  const contourScale =
    strength >= 100 ? 0.76 : strength >= 75 ? 0.82 : strength >= 50 ? 0.88 : 0.94;
  const liftAmount = strength >= 100 ? -18 : strength >= 75 ? -13 : strength >= 50 ? -8 : -4;
  const liftScale = strength >= 75 ? 1.08 : 1.04;
  const volumeScale = strength >= 100 ? 1.14 : strength >= 75 ? 1.1 : strength >= 50 ? 1.06 : 1.03;
  const hasContourChange = selectedIds.some((id) =>
    ['face-slimming', 'jawline', 'smaller-nose', 'chin'].includes(id)
  );
  const hasLiftChange = selectedIds.some((id) =>
    ['brow-lift', 'foxy-eyes', 'cheek-lift', 'eyelid-crease', 'eyebrow-shape'].includes(id)
  );
  const hasVolumeChange = selectedIds.some((id) =>
    ['fuller-lips', 'cheek-filler'].includes(id)
  );
  const hasSkinChange = selectedIds.some((id) =>
    ['botox', 'skin-smoothing', 'acne-scar', 'under-eye', 'skin-tone', 'smile-lines'].includes(id)
  );
  const transforms = [];

  if (hasContourChange) {
    transforms.push({ scaleX: contourScale }, { scaleY: 1.08 });
  }

  if (hasLiftChange) {
    transforms.push({ translateY: liftAmount }, { scale: liftScale });
  }

  if (hasVolumeChange && transforms.length === 0) {
    transforms.push({ scale: volumeScale });
  } else if (hasVolumeChange) {
    transforms.push({ scale: strength >= 75 ? 1.04 : 1.02 });
  }

  return {
    opacity: hasSkinChange ? 0.76 : 0.9,
    transform: transforms.length > 0 ? transforms : [{ scale: strength >= 75 ? 1.08 : 1.04 }]
  };
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#eeeee9'
  },
  page: {
    alignItems: 'center',
    padding: 12,
    paddingBottom: 36
  },
  appShell: {
    backgroundColor: '#f8f6f2',
    borderColor: '#ffffff',
    borderRadius: 38,
    borderWidth: 1,
    gap: 18,
    maxWidth: 560,
    padding: 14,
    paddingTop: 18,
    shadowColor: '#2b2723',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.12,
    shadowRadius: 28,
    elevation: 8,
    width: '100%'
  },
  brandHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 2
  },
  logoMark: {
    alignItems: 'center',
    backgroundColor: '#171112',
    borderRadius: 18,
    height: 54,
    justifyContent: 'center',
    overflow: 'hidden',
    width: 54
  },
  logoMaskBack: {
    alignItems: 'center',
    backgroundColor: '#cf6278',
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 20,
    height: 34,
    justifyContent: 'center',
    left: 8,
    position: 'absolute',
    top: 11,
    transform: [{ rotate: '-11deg' }],
    width: 27,
    zIndex: 1
  },
  logoMaskFront: {
    alignItems: 'center',
    backgroundColor: '#fff3ea',
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 18,
    height: 35,
    justifyContent: 'center',
    position: 'absolute',
    right: 8,
    top: 10,
    transform: [{ rotate: '9deg' }],
    width: 28,
    zIndex: 3
  },
  logoMaskEyeLeft: {
    backgroundColor: '#171112',
    borderRadius: 4,
    height: 6,
    left: 6,
    position: 'absolute',
    top: 12,
    transform: [{ rotate: '-8deg' }],
    width: 7
  },
  logoMaskEyeRight: {
    backgroundColor: '#171112',
    borderRadius: 4,
    height: 6,
    position: 'absolute',
    right: 6,
    top: 12,
    transform: [{ rotate: '8deg' }],
    width: 7
  },
  logoMaskSmileBack: {
    borderBottomColor: '#171112',
    borderBottomWidth: 2,
    borderRadius: 8,
    bottom: 8,
    height: 7,
    position: 'absolute',
    width: 12
  },
  logoMaskSmileFront: {
    borderTopColor: '#171112',
    borderTopWidth: 2,
    borderRadius: 8,
    bottom: 8,
    height: 7,
    position: 'absolute',
    width: 12
  },
  logoMaskBridge: {
    backgroundColor: '#f0a7b2',
    borderRadius: 6,
    height: 6,
    position: 'absolute',
    top: 24,
    width: 9,
    zIndex: 4
  },
  brandTextWrap: {
    flex: 1
  },
  uploadPromptBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(24, 21, 20, 0.46)',
    flex: 1,
    justifyContent: 'center',
    padding: 22
  },
  uploadPromptCard: {
    alignItems: 'center',
    backgroundColor: '#fffaf7',
    borderColor: '#eadfd8',
    borderRadius: 28,
    borderWidth: 1,
    maxWidth: 360,
    padding: 22,
    shadowColor: '#1d1716',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.18,
    shadowRadius: 28,
    width: '100%'
  },
  uploadPromptLogo: {
    height: 64,
    width: 64
  },
  uploadPromptTitle: {
    color: '#171313',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 0,
    marginTop: 14,
    textAlign: 'center'
  },
  uploadPromptText: {
    color: '#6f6660',
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
    marginTop: 8,
    textAlign: 'center'
  },
  uploadPromptActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
    width: '100%'
  },
  uploadPromptPrimary: {
    alignItems: 'center',
    backgroundColor: '#181514',
    borderRadius: 15,
    flex: 1,
    justifyContent: 'center',
    minHeight: 48
  },
  uploadPromptPrimaryText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '900'
  },
  uploadPromptSecondary: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#e2d8d1',
    borderRadius: 15,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 48
  },
  uploadPromptSecondaryText: {
    color: '#181514',
    fontSize: 15,
    fontWeight: '900'
  },
  uploadPromptClose: {
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 8
  },
  uploadPromptCloseText: {
    color: '#817772',
    fontSize: 13,
    fontWeight: '900'
  },
  appAlertBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(24, 21, 20, 0.48)',
    flex: 1,
    justifyContent: 'center',
    padding: 22
  },
  appAlertCard: {
    alignItems: 'center',
    backgroundColor: '#fffaf7',
    borderColor: '#eadfd8',
    borderRadius: 28,
    borderWidth: 1,
    maxWidth: 350,
    padding: 22,
    shadowColor: '#1d1716',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.18,
    shadowRadius: 28,
    width: '100%'
  },
  appAlertLogo: {
    height: 58,
    width: 58
  },
  appAlertTitle: {
    color: '#171313',
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: 0,
    marginTop: 14,
    textAlign: 'center'
  },
  appAlertMessage: {
    color: '#6f6660',
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
    marginTop: 8,
    textAlign: 'center'
  },
  appAlertButton: {
    alignItems: 'center',
    backgroundColor: '#181514',
    borderRadius: 15,
    justifyContent: 'center',
    marginTop: 18,
    minHeight: 48,
    width: '100%'
  },
  appAlertButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '900'
  },
  appName: {
    color: '#141111',
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: 0
  },
  appTagline: {
    color: '#7a716b',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 1
  },
  searchHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10
  },
  iconButton: {
    alignItems: 'center',
    height: 48,
    justifyContent: 'center',
    width: 42
  },
  backIcon: {
    color: '#161313',
    fontSize: 34,
    fontWeight: '300',
    lineHeight: 38
  },
  searchBox: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#bbb3ad',
    borderRadius: 17,
    borderWidth: 1.5,
    flex: 1,
    height: 54,
    justifyContent: 'center',
    paddingHorizontal: 18
  },
  searchText: {
    color: '#221f20',
    fontSize: 20,
    fontWeight: '700',
    width: '100%'
  },
  sliderIcon: {
    gap: 8,
    width: 30
  },
  sliderLine: {
    backgroundColor: '#171414',
    borderRadius: 10,
    height: 3,
    justifyContent: 'center',
    width: 28
  },
  sliderDot: {
    backgroundColor: '#ffffff',
    borderColor: '#171414',
    borderRadius: 6,
    borderWidth: 3,
    height: 11,
    position: 'absolute',
    width: 11
  },
  sliderDotRight: {
    right: 3
  },
  sliderDotLeft: {
    left: 5
  },
  filterContent: {
    gap: 8,
    paddingRight: 16,
    paddingVertical: 2
  },
  filterChip: {
    alignItems: 'center',
    borderRadius: 15,
    flexDirection: 'row',
    height: 46,
    overflow: 'hidden',
    paddingHorizontal: 16
  },
  skinFilterChip: {
    backgroundColor: '#ececea',
    paddingLeft: 0
  },
  filterSwatch: {
    flexDirection: 'row',
    height: 46,
    marginRight: 12,
    width: 58
  },
  filterSwatchHalf: {
    flex: 1
  },
  filterText: {
    color: '#211d1f',
    fontSize: 16,
    fontWeight: '800'
  },
  skinTonePanel: {
    backgroundColor: '#b07d6210',
    borderColor: '#b07d62',
    elevation: 0,
    minHeight: 92,
    shadowOpacity: 0,
    width: '100%'
  },
  skinTonePanelDisabled: {
    backgroundColor: '#f0ece7',
    elevation: 0,
    opacity: 0.6,
    shadowOpacity: 0
  },
  skinToneTitleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    minWidth: 0
  },
  skinToneTitle: {
    color: '#111111',
    flexShrink: 1,
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 0,
    lineHeight: 25
  },
  skinToneRow: {
    flexDirection: 'row',
    gap: 7,
    width: '100%'
  },
  skinToneHelper: {
    color: '#6f6660',
    fontSize: 12,
    fontWeight: '800',
    lineHeight: 17
  },
  toneSwatch: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 15,
    borderColor: 'transparent',
    borderWidth: 2,
    flex: 1,
    minHeight: 54,
    minWidth: 0,
    padding: 2
  },
  toneSwatchSelected: {
    borderColor: '#111111'
  },
  toneSwatchDisabled: {
    opacity: 0.42
  },
  toneShadeStrip: {
    borderRadius: 13,
    flexDirection: 'row',
    height: 46,
    overflow: 'hidden',
    width: '100%'
  },
  tonePatch: {
    flex: 1,
    height: '100%'
  },
  toneActiveIcon: {
    alignItems: 'center',
    backgroundColor: '#111111',
    borderRadius: 10,
    height: 20,
    justifyContent: 'center',
    position: 'absolute',
    right: 4,
    top: 4,
    width: 20
  },
  toneActiveIconText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '900',
    lineHeight: 16
  },
  toneSwatchLabel: {
    color: '#5f5752',
    fontSize: 10,
    fontWeight: '900',
    lineHeight: 12,
    textAlign: 'center'
  },
  toneSwatchLabelSelected: {
    color: '#111111'
  },
  disabledText: {
    color: '#8d857f'
  },
  studioCard: {
    backgroundColor: '#ffffff',
    borderRadius: 28,
    gap: 14,
    padding: 14,
    shadowColor: '#5b534c',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 5
  },
  studioHeader: {
    alignItems: 'flex-start',
    gap: 12
  },
  uploadStrip: {
    backgroundColor: '#f2eee9',
    borderRadius: 20,
    flexDirection: 'row',
    gap: 8,
    padding: 6
  },
  eyebrow: {
    color: '#8d463f',
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase'
  },
  title: {
    color: '#171414',
    fontSize: 27,
    fontWeight: '900',
    letterSpacing: 0,
    lineHeight: 31
  },
  subtitle: {
    color: '#635f5c',
    fontSize: 15,
    lineHeight: 21
  },
  notice: {
    backgroundColor: '#f7f2ea',
    borderRadius: 17,
    padding: 13,
    gap: 4
  },
  noticeTitle: {
    color: '#3d2d1f',
    fontSize: 15,
    fontWeight: '900'
  },
  noticeText: {
    color: '#746757',
    fontSize: 14,
    lineHeight: 20
  },
  panel: {
    backgroundColor: '#faf8f5',
    borderColor: '#e7dfd8',
    borderRadius: 22,
    borderWidth: 1,
    gap: 14,
    padding: 14
  },
  changeDock: {
    backgroundColor: '#ffffff',
    borderRadius: 28,
    gap: 14,
    padding: 14,
    position: 'relative',
    shadowColor: '#5b534c',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 5
  },
  changeSearchArea: {
    gap: 10
  },
  changeSearchHeader: {
    alignItems: 'center',
    backgroundColor: '#f8f6f2',
    borderColor: '#ded5cf',
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 52,
    paddingHorizontal: 14
  },
  changeSearchHeaderDisabled: {
    backgroundColor: '#efebe6',
    opacity: 0.62
  },
  changeSearchInput: {
    color: '#211d1d',
    flex: 1,
    fontSize: 16,
    fontWeight: '800',
    minHeight: 50,
    paddingVertical: 0
  },
  changeSearchInputDisabled: {
    color: '#9a918b'
  },
  searchClearButton: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 12,
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 10
  },
  searchClearText: {
    color: '#5e5550',
    fontSize: 12,
    fontWeight: '900'
  },
  changeFilterContent: {
    gap: 8,
    paddingRight: 2
  },
  changeFilterChip: {
    alignItems: 'center',
    backgroundColor: '#f8f6f2',
    borderColor: '#ded5cf',
    borderRadius: 15,
    borderWidth: 1,
    minHeight: 42,
    justifyContent: 'center',
    paddingHorizontal: 16
  },
  changeFilterChipSelected: {
    backgroundColor: '#181514',
    borderColor: '#181514'
  },
  changeFilterChipDisabled: {
    opacity: 0.48
  },
  changeFilterText: {
    color: '#423a36',
    fontSize: 14,
    fontWeight: '900'
  },
  changeFilterTextSelected: {
    color: '#ffffff'
  },
  selectedSummaryPanel: {
    backgroundColor: '#f8f6f2',
    borderColor: '#e4dcd5',
    borderRadius: 18,
    borderWidth: 1,
    gap: 10,
    padding: 12
  },
  selectedSummaryTitle: {
    color: '#211d1d',
    fontSize: 14,
    fontWeight: '900'
  },
  selectedSummaryEmpty: {
    color: '#8a817b',
    fontSize: 13,
    fontWeight: '800'
  },
  selectedSummaryChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  selectedSummaryChip: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7
  },
  selectedSummaryChipText: {
    fontSize: 12,
    fontWeight: '900'
  },
  detailSection: {
    gap: 10
  },
  detailSectionTitle: {
    color: '#211d1d',
    fontSize: 14,
    fontWeight: '900'
  },
  detailCardRow: {
    gap: 10,
    paddingRight: 2
  },
  detailPanel: {
    backgroundColor: '#fbfaf8',
    borderColor: '#e7dfd8',
    borderRadius: 18,
    borderWidth: 1,
    gap: 10,
    minHeight: 136,
    padding: 12,
    width: 238
  },
  detailHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8
  },
  detailAccent: {
    borderRadius: 6,
    height: 12,
    width: 12
  },
  detailTitle: {
    color: '#211d1d',
    flex: 1,
    fontSize: 14,
    fontWeight: '900'
  },
  detailActiveBadge: {
    alignItems: 'center',
    borderRadius: 999,
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  detailActiveBadgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '900'
  },
  detailChipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  detailChip: {
    backgroundColor: '#ffffff',
    borderColor: '#ded5cf',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8
  },
  detailChipDisabled: {
    opacity: 0.48
  },
  detailChipText: {
    color: '#4f4844',
    fontSize: 12,
    fontWeight: '900'
  },
  sectionTitle: {
    color: '#151313',
    fontSize: 18,
    fontWeight: '900'
  },
  sectionHeaderRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between'
  },
  sectionHeaderText: {
    flex: 1,
    gap: 4
  },
  clearButton: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#dfd5ce',
    borderRadius: 14,
    borderWidth: 1,
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: 12
  },
  clearButtonDisabled: {
    opacity: 0.45
  },
  clearButtonText: {
    color: '#59514e',
    fontSize: 13,
    fontWeight: '800'
  },
  helperText: {
    color: '#6b6360',
    fontSize: 14,
    lineHeight: 20
  },
  selectedCount: {
    color: '#4f4844',
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 19
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: '#181514',
    borderRadius: 15,
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 14
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '800'
  },
  secondaryButton: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#d8d0ca',
    borderRadius: 15,
    borderWidth: 1,
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 14
  },
  secondaryButtonText: {
    color: '#1d1918',
    fontSize: 15,
    fontWeight: '800'
  },
  previewGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12
  },
  imageSlot: {
    gap: 8,
    width: '48%'
  },
  imageSlotTitle: {
    color: '#22201f',
    fontSize: 14,
    fontWeight: '900',
    textAlign: 'center'
  },
  imageFrame: {
    aspectRatio: CROPPED_FACE_ASPECT_RATIO,
    backgroundColor: '#f0ebe6',
    borderRadius: 22,
    overflow: 'hidden'
  },
  faceImage: {
    height: '100%',
    resizeMode: 'contain',
    width: '100%'
  },
  emptyState: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    padding: 14
  },
  emptyStateText: {
    color: '#817772',
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center'
  },
  emptyStateSubtext: {
    color: '#1f1b1a',
    fontSize: 12,
    fontWeight: '900',
    marginTop: 8,
    textAlign: 'center'
  },
  cleanPreviewTint: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0
  },
  generatingOverlay: {
    alignItems: 'center',
    backgroundColor: 'rgba(36, 28, 31, 0.54)',
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0
  },
  generatingText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '800',
    marginTop: 8
  },
  previewStatus: {
    backgroundColor: '#ffffff',
    borderRadius: 17,
    padding: 12,
    gap: 4
  },
  previewStatusTitle: {
    color: '#181514',
    fontSize: 14,
    fontWeight: '900'
  },
  previewStatusText: {
    color: '#655d58',
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
    paddingHorizontal: 2,
    textAlign: 'center'
  },
  thumbnailSection: {
    backgroundColor: '#ffffff',
    borderRadius: 28,
    gap: 12,
    padding: 14,
    shadowColor: '#5b534c',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 5
  },
  thumbnailTitle: {
    color: '#151313',
    fontSize: 20,
    fontWeight: '900'
  },
  thumbnailRow: {
    alignItems: 'flex-start',
    gap: 12,
    paddingRight: 2
  },
  thumbnailCard: {
    width: 134,
    gap: 7,
    minHeight: 208
  },
  thumbnailFrame: {
    aspectRatio: CROPPED_FACE_ASPECT_RATIO,
    backgroundColor: '#e7dfd8',
    borderRadius: 18,
    overflow: 'hidden'
  },
  thumbnailImage: {
    height: '100%',
    resizeMode: 'contain',
    width: '100%'
  },
  thumbnailLoadingOverlay: {
    alignItems: 'center',
    backgroundColor: 'rgba(24, 21, 20, 0.62)',
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0
  },
  thumbnailLoadingText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '900',
    marginTop: 8
  },
  thumbnailErrorOverlay: {
    alignItems: 'center',
    backgroundColor: 'rgba(24, 21, 20, 0.72)',
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    padding: 10,
    position: 'absolute',
    right: 0,
    top: 0
  },
  thumbnailErrorText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '900',
    lineHeight: 16,
    textAlign: 'center'
  },
  thumbnailLabel: {
    color: '#22201f',
    fontSize: 16,
    fontWeight: '900',
    lineHeight: 19,
    minHeight: 40
  },
  changeRail: {
    gap: 10,
    paddingRight: 2
  },
  emptyFilterText: {
    color: '#8a817b',
    fontSize: 13,
    fontWeight: '800',
    paddingVertical: 8,
    textAlign: 'center'
  },
  changeChip: {
    backgroundColor: '#ffffff',
    borderColor: '#ded5cf',
    borderRadius: 18,
    borderWidth: 1,
    minHeight: 96,
    padding: 12,
    width: 142
  },
  changeChipDisabled: {
    opacity: 0.42
  },
  changeDot: {
    borderRadius: 7,
    height: 14,
    marginBottom: 8,
    width: 14
  },
  changeLabel: {
    color: '#211d1d',
    fontSize: 14,
    fontWeight: '900',
    lineHeight: 18
  },
  changeCategory: {
    color: '#847a74',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 5
  },
  strengthRow: {
    flexDirection: 'row',
    gap: 8
  },
  controlRow: {
    flexDirection: 'row',
    position: 'relative'
  },
  intensityPanel: {
    backgroundColor: '#ffffff',
    borderRadius: 28,
    flex: 1,
    gap: 12,
    padding: 14,
    shadowColor: '#5b534c',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 5
  },
  strengthButton: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#ded5cf',
    borderRadius: 15,
    borderWidth: 1,
    flex: 1,
    minHeight: 44,
    justifyContent: 'center'
  },
  strengthButtonSelected: {
    backgroundColor: '#181514',
    borderColor: '#181514'
  },
  strengthButtonDisabled: {
    opacity: 0.45
  },
  strengthButtonText: {
    color: '#5d5551',
    fontSize: 14,
    fontWeight: '800'
  },
  strengthButtonTextSelected: {
    color: '#ffffff'
  },
  footerActions: {
    gap: 10,
    position: 'relative'
  },
  lockedInteractionOverlay: {
    backgroundColor: 'rgba(255, 255, 255, 0.01)',
    borderRadius: 28,
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 20
  },
  generateButton: {
    alignItems: 'center',
    backgroundColor: '#181514',
    borderRadius: 17,
    flexDirection: 'row',
    gap: 10,
    minHeight: 56,
    justifyContent: 'center',
    paddingHorizontal: 16
  },
  generateButtonDisabled: {
    opacity: 0.78
  },
  generateButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '800'
  },
  footerSecondary: {
    flexDirection: 'row',
    gap: 10
  },
  footerButton: {
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    flex: 1,
    minHeight: 50,
    justifyContent: 'center',
    paddingHorizontal: 10
  },
  footerButtonDisabled: {
    opacity: 0.45
  },
  saveFooterButton: {
    backgroundColor: '#181514',
    borderColor: '#181514',
    shadowColor: '#181514',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 5
  },
  resetFooterButton: {
    backgroundColor: '#fff7f5',
    borderColor: '#e5b6ad'
  },
  footerButtonPressed: {
    opacity: 0.68,
    transform: [{ scale: 0.97 }]
  },
  saveFooterButtonPressed: {
    backgroundColor: '#5b4039',
    borderColor: '#ffb2a4',
    opacity: 0.9,
    transform: [{ scale: 0.92 }]
  },
  resetFooterButtonPressed: {
    backgroundColor: '#eebcb4',
    borderColor: '#b64030',
    opacity: 0.9,
    transform: [{ scale: 0.92 }]
  },
  footerButtonText: {
    fontSize: 14,
    fontWeight: '900',
    textAlign: 'center'
  },
  saveFooterButtonText: {
    color: '#ffffff'
  },
  resetFooterButtonText: {
    color: '#9d3325'
  },
  footerActionNotice: {
    alignItems: 'center',
    backgroundColor: '#181514',
    borderRadius: 14,
    marginTop: 10,
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 12
  },
  footerActionNoticeText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '900',
    textAlign: 'center'
  },
  privacyText: {
    color: '#746b66',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center'
  },
  zoomBackdrop: {
    backgroundColor: 'rgba(0, 0, 0, 0.92)',
    flex: 1,
    paddingTop: 48
  },
  zoomToolbar: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginHorizontal: 18,
    marginBottom: 14
  },
  zoomCloseButton: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderColor: 'rgba(255, 255, 255, 0.28)',
    borderRadius: 8,
    borderWidth: 1,
    height: 40,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  zoomCloseText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '800'
  },
  zoomGestureSurface: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    overflow: 'hidden',
    padding: 20
  },
  zoomImage: {
    height: '82%',
    resizeMode: 'contain',
    width: '100%'
  },
  zoomHint: {
    bottom: 24,
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 13,
    fontWeight: '800',
    position: 'absolute'
  },
  cropModalBackdrop: {
    backgroundColor: 'rgba(24, 21, 20, 0.62)',
    flex: 1,
    justifyContent: 'flex-end'
  },
  cropModalCard: {
    backgroundColor: '#fffaf5',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    gap: 16,
    padding: 18,
    paddingBottom: 28
  },
  cropModalHeader: {
    gap: 4
  },
  cropModalTitle: {
    color: '#181514',
    fontSize: 21,
    fontWeight: '900'
  },
  cropPreviewFrame: {
    alignItems: 'center',
    aspectRatio: 0.8,
    backgroundColor: '#181514',
    borderRadius: 24,
    justifyContent: 'center',
    overflow: 'hidden',
    width: '100%'
  },
  cropPreviewImage: {
    height: '100%',
    resizeMode: 'cover',
    width: '100%'
  },
  cropGuide: {
    position: 'absolute'
  },
  cropFrameLines: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 2
  },
  cropFrameLine: {
    backgroundColor: '#ffffff',
    position: 'absolute'
  },
  cropFrameLineTop: {
    height: 3,
    left: 0,
    right: 0,
    top: 0
  },
  cropFrameLineRight: {
    bottom: 0,
    right: 0,
    top: 0,
    width: 3
  },
  cropFrameLineBottom: {
    bottom: 0,
    height: 3,
    left: 0,
    right: 0
  },
  cropFrameLineLeft: {
    bottom: 0,
    left: 0,
    top: 0,
    width: 3
  },
  cropEdgeHandle: {
    backgroundColor: '#ffffff',
    position: 'absolute',
    zIndex: 4
  },
  cropEdgeHandleTop: {
    borderRadius: 3,
    height: 6,
    left: '36%',
    right: '36%',
    top: -2
  },
  cropEdgeHandleRight: {
    borderRadius: 3,
    bottom: '38%',
    right: -2,
    top: '38%',
    width: 6
  },
  cropEdgeHandleBottom: {
    borderRadius: 3,
    bottom: -2,
    height: 6,
    left: '36%',
    right: '36%'
  },
  cropEdgeHandleLeft: {
    borderRadius: 3,
    bottom: '38%',
    left: -2,
    top: '38%',
    width: 6
  },
  cropCornerHandle: {
    backgroundColor: '#ffffff',
    borderColor: '#181514',
    borderRadius: 9,
    borderWidth: 1,
    height: 18,
    position: 'absolute',
    width: 18,
    zIndex: 6
  },
  cropCornerTopLeft: {
    left: -8,
    top: -8
  },
  cropCornerTopRight: {
    right: -8,
    top: -8
  },
  cropCornerBottomLeft: {
    bottom: -8,
    left: -8
  },
  cropCornerBottomRight: {
    bottom: -8,
    right: -8
  },
  cropActionRow: {
    flexDirection: 'row',
    gap: 12
  },
  cropIconButton: {
    alignItems: 'center',
    borderRadius: 18,
    flex: 1,
    height: 58,
    justifyContent: 'center'
  },
  cropIconButtonPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.95 }]
  },
  cropCancelButton: {
    backgroundColor: '#f3ddd8',
    borderColor: '#e5b6ad',
    borderWidth: 1
  },
  cropRotateButton: {
    backgroundColor: '#ffffff',
    borderColor: '#ded5cf',
    borderWidth: 1
  },
  cropApplyButton: {
    backgroundColor: '#181514'
  },
  cropCancelIcon: {
    color: '#9d3325',
    fontSize: 22,
    fontWeight: '900'
  },
  cropRotateIcon: {
    color: '#181514',
    fontSize: 24,
    fontWeight: '900'
  },
  cropApplyIcon: {
    color: '#ffffff',
    fontSize: 24,
    fontWeight: '900'
  },
  saveModalBackdrop: {
    backgroundColor: 'rgba(24, 21, 20, 0.52)',
    flex: 1,
    justifyContent: 'flex-end'
  },
  saveModalCard: {
    backgroundColor: '#fffaf5',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    gap: 16,
    padding: 18,
    paddingBottom: 28
  },
  saveModalHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between'
  },
  saveModalTitleWrap: {
    flex: 1,
    gap: 3
  },
  saveModalTitle: {
    color: '#181514',
    fontSize: 21,
    fontWeight: '900'
  },
  saveModalSubtitle: {
    color: '#746b66',
    fontSize: 13,
    fontWeight: '800'
  },
  saveModalCloseButton: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#ded5cf',
    borderRadius: 14,
    borderWidth: 1,
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: 12
  },
  saveModalCloseText: {
    color: '#211d1d',
    fontSize: 13,
    fontWeight: '900'
  },
  savePreviewRow: {
    gap: 12,
    paddingRight: 2
  },
  savePreviewCard: {
    backgroundColor: '#ffffff',
    borderColor: '#ded5cf',
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    width: 142
  },
  savePreviewCardSelected: {
    borderColor: '#181514',
    borderWidth: 2
  },
  savePreviewImage: {
    backgroundColor: '#ece7e1',
    height: 150,
    resizeMode: 'cover',
    width: '100%'
  },
  savePreviewFooter: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    minHeight: 58,
    padding: 10
  },
  saveCheck: {
    alignItems: 'center',
    borderColor: '#bdb4ad',
    borderRadius: 10,
    borderWidth: 1,
    height: 22,
    justifyContent: 'center',
    width: 28
  },
  saveCheckSelected: {
    backgroundColor: '#181514',
    borderColor: '#181514'
  },
  saveCheckText: {
    color: '#ffffff',
    fontSize: 9,
    fontWeight: '900'
  },
  savePreviewLabel: {
    color: '#211d1d',
    flex: 1,
    fontSize: 12,
    fontWeight: '900',
    lineHeight: 15
  },
  saveConfirmButton: {
    alignItems: 'center',
    backgroundColor: '#181514',
    borderRadius: 17,
    flexDirection: 'row',
    gap: 10,
    minHeight: 54,
    justifyContent: 'center'
  },
  saveConfirmText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '900'
  }
});
