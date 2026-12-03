import VectorIonicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';

/**
 * The app's Ionicons, hidden from screen readers by default (S25 r10).
 *
 * An Ionicons glyph is a `Text` holding a private-use character. Left alone,
 * VoiceOver folded it into the label of the control around it (", Add
 * exercise", "Add bodyweight & sleep, ") and gave a bare glyph its own focus
 * stop that says nothing (the Finish sheet's marks, the History legend). Every
 * icon in this app sits beside words or inside a control that carries its own
 * label, so the icon is decoration: hiding it here fixes every caller at once.
 *
 * Import it under the same name — `import Ionicons from '@/components/Icon'` —
 * so call sites, `typeof Ionicons.glyphMap` and the a11y source scans stay as
 * they are. A caller that needs the glyph read can still pass its own props;
 * they win over these defaults.
 */
function Ionicons(props: ComponentProps<typeof VectorIonicons>) {
  return (
    <VectorIonicons
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      {...props}
    />
  );
}

Ionicons.glyphMap = VectorIonicons.glyphMap;

export default Ionicons;
