// 정보 출처 쪽: web/index.html #menuSources 글 그대로 + syung.css .source-list.
import { t } from '../../i18n/t';
import { Fragment, type ReactNode } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { tokens } from '../../theme/tokens';
import { useTheme, type Theme } from '../../theme/useTheme';

const open = (url: string) => { Linking.openURL(url).catch(() => undefined); };

function Link({ theme, url, children }: { theme: Theme; url: string; children: string }) {
  return <Text accessibilityRole="link" onPress={() => open(url)} style={[styles.link, { color: theme.color.ink }]}>{children}</Text>;
}

export function Sources() {
  const theme = useTheme();
  const rows: { title: string; body: ReactNode; link?: [string, string] }[] = [
    { title: t('sources.lines'), body: t('sources.linesBody'), link: ['ktdb.go.kr', 'https://www.ktdb.go.kr/'] },
    { title: t('sources.trainLive'), body: t('sources.trainLiveBody'), link: ['data.seoul.go.kr', 'https://data.seoul.go.kr/'] },
    { title: t('sources.busLines'), body: t('sources.busLinesBody'), link: ['data.seoul.go.kr', 'https://data.seoul.go.kr/'] },
    { title: t('sources.maeulTime'), body: t('sources.maeulTimeBody'), link: ['t-data.seoul.go.kr', 'https://t-data.seoul.go.kr/'] },
    { title: t('sources.busLive'), body: t('sources.busLiveBody') },
    { title: t('sources.weather'), body: t('sources.weatherBody'), link: ['data.go.kr', 'https://www.data.go.kr/data/15084084/openapi.do'] },
    { title: t('sources.events'), body: t('sources.eventsBody'), link: ['data.seoul.go.kr', 'https://data.seoul.go.kr/'] },
    { title: t('funPlaces.name'), body: t('sources.funPlacesBody'), link: ['data.go.kr', 'https://www.data.go.kr/data/15101578/openapi.do'] },
    { title: t('sources.buildings'), body: t('sources.buildingsBody'), link: ['vworld.kr', 'https://www.vworld.kr/'] },
    { title: t('sources.roads'), body: t('sources.roadsBody'), link: ['vworld.kr', 'https://www.vworld.kr/dtmk/dtmk_ntads_s002.do?dsId=30057'] },
    { title: t('sources.sidewalks'), body: t('sources.sidewalksBody'), link: ['vworld.kr', 'https://www.vworld.kr/dtmk/dtmk_ntads_s002.do?dsId=20250121DS00018'] },
    { title: t('sources.shops'), body: t('sources.shopsBody'), link: ['data.go.kr', 'https://www.data.go.kr/data/15083033/fileData.do'] },
    {
      title: t('sources.map'),
      body: <Fragment><Link theme={theme} url="https://openmaptiles.org/">© OpenMapTiles</Link>{' · '}<Link theme={theme} url="https://www.openstreetmap.org/copyright">© OpenStreetMap</Link>{t('sources.mapBody')}</Fragment>,
    },
  ];
  const text = { color: theme.color.secondary, fontFamily: theme.font.body };
  return (
    <View style={styles.list}>
      {rows.map((row, index) => (
        <View key={row.title} style={[styles.row, index < rows.length - 1 && { borderBottomWidth: 1, borderBottomColor: theme.color.rule }]}>
          <Text style={[styles.title, { color: theme.color.ink, fontFamily: theme.font.body }]}>{row.title}</Text>
          <Text style={[styles.body, text]}>{row.body}</Text>
          {row.link ? <Text style={[styles.body, text]}><Link theme={theme} url={row.link[1]}>{row.link[0]}</Link></Text> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 10 },
  row: { gap: 2, paddingVertical: tokens.space[3] },
  title: { fontSize: tokens.text[15], lineHeight: 22.5, fontWeight: tokens.weight.bold },
  body: { fontSize: tokens.text[14], lineHeight: 21 },
  link: { textDecorationLine: 'underline' },
});
