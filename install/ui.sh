#!/usr/bin/env bash
# Pustaka tampilan step-by-step (di-source oleh setup.sh dan update.sh).
# Variabel dari pemanggil: TOTAL_STEPS, INSTALL_LOG, IS_TTY (1 = terminal interaktif)
# run_step "Judul" <path-skrip | nama-fungsi> [fatal=1|0]
# VERBOSE=1 menampilkan output mentah langsung di layar.

GREEN="${GREEN:-\033[0;32m}"; CYAN="${CYAN:-\033[0;36m}"
YELLOW="${YELLOW:-\033[0;33m}"; RED="${RED:-\033[0;31m}"; NC="${NC:-\033[0m}"
PINK="${PINK:-\033[1;95m}"; ROSE="${ROSE:-\033[0;35m}"; HEART="${HEART:-\033[1;91m}"
BOLD='\033[1m'; DIM='\033[2m'
TOTAL_STEPS="${TOTAL_STEPS:-1}"
STEP_NO=0
IS_TTY="${IS_TTY:-0}"
INSTALL_LOG="${INSTALL_LOG:-/tmp/tunnel-install.log}"
BAR_HEAVY="  ♡$(printf '━%.0s' $(seq 1 48))♡"
BAR_THIN="  ·$(printf '─%.0s' $(seq 1 48))·"

_step_exec() {
    if declare -F "$1" >/dev/null 2>&1; then "$1"; else bash "$1"; fi
}

run_step() {
    local title="$1" script="$2" fatal="${3:-1}"
    local sdir slog rc=0 start=$SECONDS dur pid i=0 use_tty=0
    local frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
    STEP_NO=$((STEP_NO + 1))
    sdir="$(mktemp -d "${TMPDIR:-/tmp}/tunnel-step.XXXXXX")"
    chmod 700 "$sdir"
    slog="$(mktemp "${sdir}/step-${STEP_NO}.XXXXXX")"

    echo ""
    echo -e "  ${PINK}     .━━━━━━━━━━━━.           .━━━━━━━━━━━━.     ${NC}"
    echo -e "  ${ROSE}   ╱'              '╲   ${HEART}♥${ROSE}   ╱'              '╲   ${NC}"
    printf "  ${ROSE}  ╲${NC}  ${HEART}♥${NC} ${BOLD}%-39.39s${NC}  ${ROSE}╱${NC}\n" "STEP ${STEP_NO}/${TOTAL_STEPS}  ${title}"
    echo -e "  ${ROSE}    '╲_____________________________________╱'    ${NC}"

    if [[ "${VERBOSE:-0}" == "1" ]]; then
        local had_e=0
        [[ $- == *e* ]] && had_e=1
        set +e
        ( (( had_e )) && set -e; _step_exec "$script" ) 2>&1 | tee "$slog"
        rc=${PIPESTATUS[0]}
        (( had_e )) && set -e
    else
        _step_exec "$script" >"$slog" 2>&1 &
        pid=$!
        if [[ "$IS_TTY" -eq 1 ]]; then
            ( : >/dev/tty ) 2>/dev/null && use_tty=1
            while kill -0 "$pid" 2>/dev/null; do
                if [[ "$use_tty" -eq 1 ]]; then
                    printf "\r  ${CYAN}%s${NC} %s ${DIM}(%ds)${NC}\033[K" "${frames[i % 10]}" "$title" "$((SECONDS - start))" >/dev/tty
                else
                    printf "\r  ${CYAN}%s${NC} %s ${DIM}(%ds)${NC}\033[K" "${frames[i % 10]}" "$title" "$((SECONDS - start))"
                fi
                i=$((i + 1)); sleep 0.12
            done
            if [[ "$use_tty" -eq 1 ]]; then
                printf "\r\033[K" >/dev/tty
            else
                printf "\r\033[K"
            fi
        fi
        wait "$pid" || rc=$?
    fi
    if [[ "${VERBOSE:-0}" != "1" ]] || [[ "${STDOUT_TEED:-0}" != "1" && ! -p /dev/stdout ]]; then
        cat "$slog" >> "$INSTALL_LOG" 2>/dev/null || true
    fi
    dur=$((SECONDS - start))

    if [[ $rc -eq 0 ]]; then
        if [[ "${VERBOSE:-0}" != "1" ]]; then
            grep -E '^\S*\[(\+|!)\]|dilewati' "$slog" 2>/dev/null | sed 's/^/    /' | head -n 6 || true
        fi
        rm -f "$slog"
        rmdir "$sdir" 2>/dev/null || true
        echo -e "${GREEN}${BAR_HEAVY}${NC}"
        echo -e "  ${GREEN}${BOLD}♥ INSTALL SUCCESS${NC}  ${title}  ${DIM}(${dur}s)${NC}"
        echo -e "${DIM}${BAR_THIN}${NC}"
    elif [[ "$fatal" == "0" ]]; then
        rm -f "$slog"
        rmdir "$sdir" 2>/dev/null || true
        echo -e "${YELLOW}${BAR_HEAVY}${NC}"
        echo -e "  ${YELLOW}${BOLD}♡ SKIPPED${NC}  ${title}  ${DIM}(exit ${rc}, lanjut)${NC}"
        echo -e "${DIM}${BAR_THIN}${NC}"
    else
        echo -e "${RED}${BAR_HEAVY}${NC}"
        echo -e "  ${RED}${BOLD}✘ INSTALL FAILED${NC}  ${title}  ${DIM}(exit ${rc})${NC}"
        echo -e "${RED}${BAR_HEAVY}${NC}"
        echo -e "${YELLOW}Log terakhir step ini:${NC}"
        tail -n 25 "$slog" | sed 's/^/  | /'
        rm -f "$slog"
        rmdir "$sdir" 2>/dev/null || true
        echo -e "\nLog lengkap: ${INSTALL_LOG}"
        exit "$rc"
    fi
}
