from worker.format import format_total


def build_report(totals):
    return [format_total(t) for t in totals]
