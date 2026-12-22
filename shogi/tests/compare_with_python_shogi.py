"""우리 규칙 코드의 합법수를 독립 구현인 python-shogi와 국면마다 대조한다.

준비: pip install python-shogi
실행: node dump_positions.js 200 | python compare_with_python_shogi.py
"""
import sys
import shogi

count = moves = checks = 0
for line in sys.stdin:
    sfen, in_check, ours = line.rstrip("\n").split("\t")
    board = shogi.Board(sfen)
    theirs = sorted(m.usi() for m in board.legal_moves)
    if ours.split() != theirs or board.is_check() != (in_check == "1"):
        print("불일치:", sfen)
        print("  우리만:", sorted(set(ours.split()) - set(theirs)))
        print("  상대만:", sorted(set(theirs) - set(ours.split())))
        sys.exit(1)
    count += 1
    moves += len(theirs)
    checks += in_check == "1"
print(f"국면 {count}개(장군 {checks}개), 합법수 {moves}개 모두 일치")
