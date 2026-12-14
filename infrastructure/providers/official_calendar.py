from datetime import date, datetime, time
from zoneinfo import ZoneInfo

from domain.market_calendar import EconomicEvent

TCMB_PPK = (
    "https://www.tcmb.gov.tr/wps/wcm/connect/TR/"
    "TCMB%20TR/Main%20Menu/Temel%20Faaliyetler/Para%20Politikasi/PPK/"
)
TUIK = "https://veriportali.tuik.gov.tr/Bulten/Index?p=Tuketici-Fiyat-Endeksi-Kasim-2026-58299"
BLS = "https://www.bls.gov/schedule/2026/12_sched_list.htm"
BLS_CPI = "https://www.bls.gov/schedule/news_release/cpi.htm"
BLS_EMPLOYMENT = "https://www.bls.gov/schedule/news_release/empsit.htm"
FED = "https://www.federalreserve.gov/newsevents/2026-december.htm"
FED_2027 = "https://www.federalreserve.gov/newsevents/pressreleases/monetary20261112a.htm"


def _release(stamp, country, title, agency, source, importance="high"):
    when = datetime.fromisoformat(stamp)
    return EconomicEvent(when.date(), country, title, agency, source, when, importance)


class OfficialCalendar:
    """Dated publication schedule. Missing time stays unknown."""

    def events(self) -> tuple[EconomicEvent, ...]:
        ppk = (
            "2026-01-22",
            "2026-03-12",
            "2026-04-22",
            "2026-06-11",
            "2026-07-23",
            "2026-09-10",
            "2026-10-22",
            "2026-12-10",
            "2027-01-21",
            "2027-03-18",
            "2027-04-22",
            "2027-06-10",
        )
        events = [
            EconomicEvent(
                date.fromisoformat(day),
                "TR",
                "Para Politikası Kurulu kararı",
                "TCMB",
                TCMB_PPK + day[:4],
            )
            for day in ppk
        ]
        events.extend(
            [
                _release(
                    "2026-12-03T10:00:00+03:00", "TR", "Kasım tüketici fiyat endeksi", "TÜİK", TUIK
                ),
                EconomicEvent(
                    date(2027, 1, 4), "TR", "Aralık tüketici fiyat endeksi", "TÜİK", TUIK
                ),
                EconomicEvent(
                    date(2026, 12, 17),
                    "TR",
                    "Para Politikası Kurulu toplantı özeti",
                    "TCMB",
                    TCMB_PPK + "2026",
                ),
                _release("2026-12-04T08:30:00-05:00", "US", "Kasım istihdam raporu", "BLS", BLS),
                _release("2026-12-09T14:00:00-05:00", "US", "FOMC faiz kararı", "Fed", FED),
                _release(
                    "2026-12-10T08:30:00-05:00", "US", "Kasım tüketici fiyat endeksi", "BLS", BLS
                ),
                _release(
                    "2026-12-15T08:30:00-05:00", "US", "Kasım üretici fiyat endeksi", "BLS", BLS
                ),
                _release(
                    "2026-12-17T08:30:00-05:00",
                    "US",
                    "Kasım ithalat ve ihracat fiyat endeksleri",
                    "BLS",
                    BLS,
                    "medium",
                ),
                _release(
                    "2026-12-30T14:00:00-05:00", "US", "FOMC toplantı tutanakları", "Fed", FED
                ),
            ]
        )
        eastern = ZoneInfo("America/New_York")
        for dates, name, source in (
            (
                "01-13 02-11 03-10 04-13 05-12 06-10 07-14 08-11 09-14 10-14 11-10 12-10",
                "Tüketici fiyat endeksi",
                BLS_CPI,
            ),
            (
                "01-08 02-05 03-05 04-02 05-07 06-04 07-02 08-06 09-03 10-08 11-05 12-03",
                "İstihdam raporu",
                BLS_EMPLOYMENT,
            ),
        ):
            for day in dates.split():
                release_day = date.fromisoformat("2027-" + day)
                when = datetime.combine(release_day, time(8, 30), eastern)
                events.append(EconomicEvent(release_day, "US", name, "BLS", source, when))
        for day in ("01-27", "03-17", "04-28", "06-09", "07-28", "09-15", "10-27", "11-17"):
            title = "FOMC strateji toplantısı" if day == "10-27" else "FOMC faiz kararı"
            events.append(
                EconomicEvent(
                    date.fromisoformat("2027-" + day), "US", title + " (planlanan)", "Fed", FED_2027
                )
            )
        return tuple(sorted(events, key=lambda e: (e.day, e.scheduled_at is None, e.scheduled_at)))
