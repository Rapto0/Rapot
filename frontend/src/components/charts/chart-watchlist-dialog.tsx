import { ActionDialog } from "@/components/ui/action-dialog"
import type { WatchlistDialogState } from "./chart-constants"

interface ChartWatchlistDialogProps {
    dialog: WatchlistDialogState
    onValueChange: (value: string) => void
    onCancel: () => void
    onConfirm: () => void
}

function dialogCopy(dialog: NonNullable<WatchlistDialogState>) {
    switch (dialog.type) {
        case "addSymbol":
            return { title: "Listeye sembol ekle", description: "BTCUSDT, ETH/USD veya THYAO", confirmLabel: "Ekle", placeholder: "Sembol" }
        case "renameWatchlist":
            return { title: "Liste adını değiştir", confirmLabel: "Güncelle", placeholder: "Liste adı" }
        case "createWatchlist":
            return { title: "Yeni izleme listesi", confirmLabel: "Oluştur", placeholder: "Liste adı" }
        case "deleteWatchlist":
            return { title: "İzleme listesini sil", description: `${dialog.watchlistName} listesi silinecek.`, confirmLabel: "Sil" }
        case "clearWatchlist":
            return { title: "Listeyi temizle", description: `${dialog.watchlistName} listesindeki tüm satırlar silinecek.`, confirmLabel: "Temizle" }
        case "clearWatchlistNotes":
            return { title: "Liste notlarını temizle", description: `${dialog.watchlistName} listesinin notları silinecek.`, confirmLabel: "Temizle" }
    }
}

export function ChartWatchlistDialog({ dialog, onValueChange, onCancel, onConfirm }: ChartWatchlistDialogProps) {
    const copy = dialog ? dialogCopy(dialog) : null
    const hasValue = dialog !== null && "value" in dialog
    return (
        <ActionDialog
            open={dialog !== null}
            title={copy?.title ?? ""}
            description={copy?.description}
            mode={hasValue ? "prompt" : "confirm"}
            variant={hasValue ? "default" : "danger"}
            value={hasValue ? dialog.value : ""}
            placeholder={copy?.placeholder}
            confirmLabel={copy?.confirmLabel}
            cancelLabel="Vazgeç"
            onValueChange={onValueChange}
            onCancel={onCancel}
            onConfirm={onConfirm}
        />
    )
}
