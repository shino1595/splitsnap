import * as React from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing, themed } from '../theme';
import { AppText } from './AppText';
import { IconButton } from './Button';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children?: React.ReactNode;
  /** Pinned below the content (e.g. a Done button); gets the bottom safe-area inset. */
  footer?: React.ReactNode;
  /** false = children manage their own scrolling (e.g. a FlatList). Default true. */
  scroll?: boolean;
  /** The sheet's ScrollView, so a sheet can bring a field into view (scroll mode only). */
  scrollRef?: React.Ref<ScrollView>;
  /**
   * Runs once after each close, when the sheet is gone. Open the next screen here, not in the
   * tap handler: iOS can't slide a modal screen up while this sheet is still fading out.
   */
  onClosed?: () => void;
  testID?: string;
}

const PANEL_MAX_WIDTH = 640;
/** iOS reports the end of the fade (Modal onDismiss); this is the fallback if it never does. */
const IOS_CLOSE_FALLBACK_MS = 800;

/** Bottom sheet built on RN Modal: the backdrop fades in while the panel slides up. */
export function Sheet({ visible, onClose, title, children, footer, scroll = true, scrollRef, onClosed, testID }: SheetProps) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const progress = React.useRef(new Animated.Value(0)).current;

  const onClosedRef = React.useRef(onClosed);
  React.useLayoutEffect(() => {
    onClosedRef.current = onClosed;
  });
  const wasVisible = React.useRef(visible);
  const closing = React.useRef(false);
  const finishClose = React.useCallback(() => {
    if (!closing.current) return;
    closing.current = false;
    onClosedRef.current?.();
  }, []);

  React.useEffect(() => {
    const wasOpen = wasVisible.current;
    wasVisible.current = visible;
    if (visible) {
      closing.current = false;
      return undefined;
    }
    if (!wasOpen) return undefined;
    closing.current = true;
    // Android and web can open the next screen right away: it appears under the fading sheet.
    if (Platform.OS !== 'ios') {
      finishClose();
      return undefined;
    }
    const timer = setTimeout(finishClose, IOS_CLOSE_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [visible, finishClose]);

  // Layout effect: the reset lands before paint, so a re-opened sheet never flashes fully open.
  React.useLayoutEffect(() => {
    if (!visible) return;
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [visible, progress]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [80, 0] });
  const bottomPad = Math.max(insets.bottom, spacing.lg);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      onDismiss={finishClose}
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={['portrait', 'landscape']}
    >
      {/* The keyboard pads the bottom; the top keeps clear of the status bar, so a tall sheet
          shrinks to the space left (its content scrolls) instead of being pushed off the top. */}
      <KeyboardAvoidingView
        style={[styles.root, { paddingTop: insets.top + spacing.md }]}
        behavior={Platform.OS === 'web' ? undefined : 'padding'}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <Animated.View
          testID={testID}
          style={[
            styles.panel,
            { maxHeight: Math.round(height * 0.88) - insets.top, transform: [{ translateY }] },
          ]}
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <AppText variant="heading" numberOfLines={1} style={styles.title} accessibilityLabel={title}>
              {title ?? ''}
            </AppText>
            <IconButton icon="close" onPress={onClose} accessibilityLabel="Close" color={colors.textMuted} />
          </View>
          {scroll ? (
            <ScrollView
              ref={scrollRef}
              style={styles.scroll}
              contentContainerStyle={[styles.content, !footer && { paddingBottom: bottomPad }]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {children}
            </ScrollView>
          ) : (
            <View style={[styles.body, !footer && { paddingBottom: bottomPad }]}>{children}</View>
          )}
          {footer ? <View style={[styles.footer, { paddingBottom: bottomPad }]}>{footer}</View> : null}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = themed((colors) => StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  panel: {
    alignSelf: 'center',
    // Shrinks when the keyboard takes space: without it a tall sheet overflows off the top.
    flexShrink: 1,
    width: '100%',
    maxWidth: PANEL_MAX_WIDTH,
    backgroundColor: colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: 'hidden',
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginTop: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
    minHeight: 52,
  },
  title: { flex: 1 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  body: { flexShrink: 1, paddingHorizontal: spacing.lg },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.card,
  },
}));
