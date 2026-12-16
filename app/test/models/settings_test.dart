import 'package:flutter_test/flutter_test.dart';
import 'package:wanderer/models/settings.dart';

void main() {
  test('editing units preserves a language supported only on the web', () {
    for (final code in ['zh-Hant', 'ja']) {
      final settings = Settings.fromJson({'language': code, 'unit': 'metric'});
      final update = settings.copyWith(unit: 'imperial').toJson();
      expect(update['unit'], 'imperial');
      expect(update.containsKey('language'), isFalse);
      expect(
        settings.copyWith(language: Language.zh).toJson()['language'],
        'zh',
      );
    }
  });
}
