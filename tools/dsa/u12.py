"""CSEG1043, Units I and II. Each trace is a sequence of stable snapshots."""
from dsa_model import L

LESSONS = [
    L(
        "Choosing a data structure",
        "A weather station stores one temperature per hour. A help desk receives requests that must be handled in order. Both hold sequences, but the station needs to jump to an hour and the desk needs to remove the oldest request.",
        [
            ("Name the elements and operations", "An element is one stored item, such as a reading or a request record. A key identifies an item for lookup. List the operations clients need, their frequencies and the largest expected input before choosing a representation."),
            ("Classify the relationships", "A linear structure gives elements an order, as in an array, stack or queue. A tree branches from a root and a graph permits more general connections. A road network needs edges between places even if its records happen to occupy adjacent memory."),
            ("Separate order from storage", "An array stores equal-sized elements contiguously. A linked sequence stores the order in links, which cost space but allow changes at known positions without shifting a suffix. Either representation can implement first-in, first-out service."),
            ("State what must stay true", "An invariant is a condition that every valid operation preserves. In a partially filled array, 0 ≤ length ≤ capacity and only the first length slots contain live entries. Reading an unused slot can return an indeterminate value even when the address lies inside the array."),
        ],
        """#include <stddef.h>
#include <stdbool.h>

typedef struct {
    int readings[24];
    size_t length;
} Day;

bool record(Day *d, int temperature) {
    if (!d || d->length >= 24) return false;
    d->readings[d->length] = temperature;
    ++d->length;
    return true;
}
// Begin with Day today = {0};""",
        ("Eight numbered lockers receive 1,000 direct lookups and one full inventory. Compare a direct array with a linked list if every lookup asks for locker 7 and numbering starts at 0.", [
            "Store locker i at index i. Each lookup uses one indexed read. Inventory visits all eight records.",
            "The array needs 1,000 + 8 = 1,008 record visits.",
            "A list starting at locker 0 visits eight nodes for each lookup. It needs 8,000 + 8 = 8,008 visits.",
            "Choose the array for this dense set of identifiers. These counts measure visits, so differences in cache and allocation costs are still outside the model.",
        ]),
        ("Which entries may a reader use as a four-slot log fills?", [
            (["·", "·", "·", "·"], [], "Length is zero. The four reserved positions hold no readings yet."),
            (["17", "·", "·", "·"], [0], "Write the first reading at index 0 and set length to 1."),
            (["17", "21", "·", "·"], [1], "Append 21. The next free index is now 2."),
            (["17", "21", "20", "19"], [2, 3], "Two more readings bring length to capacity."),
            (["17", "21", "20", "19"], [1], "Read hour 1 directly. A fifth append would have to fail or allocate more space."),
        ]),
        [
            ("What is the element and what is the key in a directory indexed by employee number?", "The element is an employee record. Its employee number is the lookup key. Several records could share a name, so names alone may be ambiguous."),
            ("A sequence of six names uses eight slots. Which index takes the next name? Which is the last live index before the append?", "Use index 6 for the append. The previous last name is at index 5. Slot 7 remains free after the append."),
            ("A navigation app must store one-way streets and offer undo for recent edits. Choose two logical structures and justify each.", "A directed graph represents streets as edges from origins to destinations. A stack keeps edits in reverse time order so the most recent change is undone first."),
        ],
    ),
    L(
        "Storage and dynamic memory",
        "A class enrolment count arrives at runtime. Reserving a huge fixed array wastes memory, while guessing too small can lead to an out-of-bounds write. Allocate exactly the requested space and make the owner responsible for releasing it.",
        [
            ("Track object lifetime", "An ordinary block-local variable has automatic storage duration and ceases to exist when control leaves its block. A static object lasts for the program. An allocated object persists until it is freed, even if the local pointer used to allocate it goes out of scope."),
            ("Allocate safely", "malloc returns uninitialised storage or a null pointer. Check the count before multiplying by the element size, because an unsigned overflow can produce a dangerously small allocation. calloc takes a count and an element size and sets all allocated bytes to zero."),
            ("Make ownership explicit", "An owner must eventually call free on the allocation's original pointer, exactly once. Borrowed pointers let other routines use the object while it lives. Setting one pointer to NULL after free does not repair aliases, which now dangle."),
            ("Resize without losing data", "For a positive new size, assign realloc's result to a temporary pointer. On failure the old allocation is still valid. After success use only the returned pointer, recompute interior pointers and initialise any new entries before reading them."),
        ],
        """#include <stdint.h>
#include <stdlib.h>

int *new_scores(size_t n) {
    if (n == 0 || n > SIZE_MAX / sizeof(int))
        return NULL;
    int *a = malloc(n * sizeof *a);
    if (!a) return NULL;
    for (size_t i = 0; i < n; ++i)
        a[i] = -1;  // no score recorded
    return a;       // caller owns this array
}""",
        ("A program stores 120 integers of four bytes each. A later request grows the array to 180 integers and fails. What can the caller safely use?", [
            "The first successful request owns 120 × 4 = 480 bytes. Valid indices run from 0 to 119.",
            "Compute the new size after checking the multiplication. The resize request asks for 720 bytes.",
            "A null result for this positive size leaves the original 480 bytes intact. Retain the original pointer and count.",
            "Report the failure or try another strategy. Free the original block once when its owner is finished.",
        ]),
        ("Follow ownership when a block moves during a successful resize.", [
            (["owner ∅", "A free", "B free"], [0], "The caller has no allocation."),
            (["owner A", "A 2 ints", "B free"], [0, 1], "Allocate two integers, initialise them to 3 and 8, and keep the base pointer."),
            (["owner A", "A 3,8", "tmp ∅"], [1, 2], "A first attempt to grow fails. A and its two values are still usable."),
            (["tmp B", "A gone", "B 3,8,?"], [0, 2], "A retry succeeds at B. A's lifetime ends, and the added integer needs a value."),
            (["owner B", "A free", "B 3,8,5"], [0, 2], "Assign the result to the owner and initialise the new slot."),
            (["owner ∅", "A free", "B free"], [0, 2], "Release B and clear the owner's pointer."),
        ]),
        [
            ("Why is returning the address of a local int array unsafe?", "Its automatic lifetime ends on return. The caller must supply storage or receive an allocation with a documented ownership rule."),
            ("A platform has SIZE_MAX = 65,535 and each element takes 12 bytes. What is the largest representable element count for a single byte-size calculation?", "Floor division gives 5,461. That needs 65,532 bytes. One more element needs 65,544 bytes and overflows this size type. A representable request may still fail."),
            ("Two pointers refer to one allocated block. One is freed and set to NULL. Should the second be freed too?", "No. The block has already been released. Discard the second pointer without dereferencing or freeing it. A second free would have undefined behaviour."),
        ],
    ),
    L(
        "Garbage collection and compaction",
        "An editor closes a document whose objects still point to one another. Can their memory be reclaimed? Trace which objects the running program can still reach, then examine whether the remaining free space is usable.",
        [
            ("Start from roots", "A managed runtime knows which live references in stacks, registers and global variables are roots. Following references from those roots identifies reachable objects. A cycle with no path from any root is unreachable even if every object in it has an incoming reference."),
            ("Compare collection strategies", "Reference counting decrements a count when a reference disappears and can reclaim an object at zero. A plain counter misses isolated cycles. A tracing collector marks reachable objects once and sweeps unmarked ones. A full mark and sweep scans objects and reachable references, usually O(V + E) for V objects and E references."),
            ("Explain fragmentation", "External fragmentation leaves enough free bytes in total but splits them into small holes. Internal fragmentation is unused space inside allocated blocks, for example from rounding a request to an allocation class. Compaction moves survivors together to coalesce free space."),
            ("Know when movement is safe", "A moving collector must update every live reference or use stable handles. C has no automatic tracing collector. Arbitrary malloc objects cannot safely be moved behind raw pointers. Explicit free, documented ownership and carefully controlled arrays of handles are practical C techniques."),
        ],
        """// Pseudocode for a tracing collector
for each object x:
    x.marked = false
work = stack of non-null roots
while work is not empty:
    x = work.pop()
    if x.marked: continue
    x.marked = true
    for each non-null reference y in x:
        work.push(y)
for each allocated object x:
    if not x.marked: reclaim(x)""",
        ("A 24-byte arena holds live A (6 bytes), a 5-byte hole, live B (4 bytes), then a 9-byte hole. Can it satisfy a 12-byte contiguous request, ignoring alignment?", [
            "There are 5 + 9 = 14 free bytes, but the largest free run contains only 9 bytes.",
            "With permission to relocate objects, move B from offset 11 to offset 6, placing it immediately after A.",
            "Fix references to B. The two live objects now occupy offsets 0 through 9.",
            "Offsets 10 through 23 form a 14-byte run. Allocate 12 bytes and leave two free.",
        ]),
        ("Which objects survive when the only root points to A, A points to C, and B and D point to each other?", [
            (["A→C", "B→D", "C", "D→B"], [0], "Begin with A on the work stack. All mark bits are clear."),
            (["A ✓", "B→D", "C", "D→B"], [0, 2], "Mark A and put its child C on the stack."),
            (["A ✓", "B→D", "C ✓", "D→B"], [2], "Mark C. It has no outgoing links, so tracing ends."),
            (["A ✓", "free", "C ✓", "free"], [1, 3], "Sweep B and D. References within their unreachable cycle do not save them."),
            (["A→C", "C", "free", "free"], [0, 1], "Move C next to A and fix A's reference. Two adjacent slots are now free."),
        ]),
        [
            ("A root reaches P, P reaches Q, and R points to P. Does R survive a tracing collection?", "Only if another path reaches R. Traversal follows outgoing references. The edge from R to P gives no path back to R."),
            ("Why can two isolated objects pointing to each other survive simple reference counting?", "Each still has an incoming reference and its count stays at least one. Neither reaches zero, even after all external references disappear."),
            ("Three free runs contain 8, 6 and 7 bytes. Can a 15-byte object fit before and after full compaction? Assume no alignment constraints or pinned objects.", "Before compaction the largest run is 8, so the answer is no. After compaction the combined run has 21 bytes. The object fits and leaves 6 bytes."),
        ],
    ),
    L(
        "Iteration and recursion",
        "A sensor stores four readings. An iterative sum carries a running total, while a recursive sum asks a shorter prefix for its answer. Follow where each method remembers the work still to do.",
        [
            ("Prove a loop by its invariant", "Before iteration i, total equals the sum of the first i readings. The empty prefix gives zero. Adding a[i] extends the claim to i + 1. When i reaches n, the invariant describes the required result."),
            ("Design a recursive call", "Specify a base case with an immediate answer and a measure that strictly decreases towards it. To sum n items, use the answer for n − 1 items and add a[n − 1]. Test n == 0 first so unsigned subtraction cannot wrap."),
            ("Count live calls", "Each unfinished call needs the information required when it resumes. A conventional implementation keeps this in a stack frame. A chain of n calls takes Θ(n) auxiliary space without optimisation. The loop needs Θ(1) extra space. Both perform Θ(n) additions."),
            ("Choose for the input", "Recursive routines often mirror branching trees naturally. A long linear chain can exceed the available call stack. Replacing calls with an explicit stack gives control over allocation and failure, though it may still require space proportional to the depth."),
        ],
        """#include <stddef.h>

// All intermediate sums must fit in long long.
long long sum_loop(const int *a, size_t n) {
    long long total = 0;
    for (size_t i = 0; i < n; ++i)
        total += a[i];
    return total;
}

long long sum_rec(const int *a, size_t n) {
    if (n == 0) return 0;
    return sum_rec(a, n - 1) + a[n - 1];
}""",
        ("Compare the calls and running totals for [4, −1, 7, 2].", [
            "The loop begins with 0 and produces 4, 3, 10 and 12.",
            "The recursive call sizes descend through 4, 3, 2, 1 and 0. The empty prefix returns 0.",
            "As calls return, add 4, then −1, then 7, then 2. The totals match the loop at every prefix.",
            "The largest number of simultaneously active sum_rec calls is five, including the base case.",
        ]),
        ("How does sum_rec([5, 2, 6], 3) unwind? The rightmost cell is the current call.", [
            (["S(3)"], [0], "The full prefix needs the sum of two elements plus 6."),
            (["+6", "S(2)"], [1], "Remember 6 and ask for S(2)."),
            (["+6", "+2", "S(1)"], [2], "Remember 2 and ask for S(1)."),
            (["+6", "+2", "+5", "S(0)"], [3], "The empty prefix returns 0. No element is read."),
            (["+6", "+2", "5"], [2], "Return 0 + 5 to the waiting call."),
            (["+6", "7"], [1], "Return 5 + 2."),
            (["13"], [0], "The last pending addition gives 7 + 6 = 13."),
        ]),
        [
            ("How many additions does sum_rec perform for n = 0 and n = 5?", "The base case does no additions. Five nonempty calls each add one value, for a total of five."),
            ("A routine calls itself with n − 2 and stops only at n == 0. Why can a call with n = 5 fail?", "The sequence 5, 3, 1 skips zero. Signed values continue below zero and unsigned subtraction wraps. Supply a correct base case for 1 as well as 0."),
            ("A tree has 1,023 nodes and ten levels. A depth-first recursive walk makes one call per node, skipping null links. How many calls are active at once at most?", "There is one active call per node on the path currently being explored. The maximum is ten, even though 1,023 calls run in total."),
        ],
    ),
    L(
        "Asymptotic analysis",
        "A program compares every pair of students to detect duplicate roll numbers. It is fast for a tutorial group. What happens when the same program checks the entire university?",
        [
            ("Define the size and the cost", "Use n for the number of records and count one equality comparison as a basic operation when keys have fixed size. State whether the count describes a particular input, the worst case, or an expectation over a specified distribution."),
            ("Read the bounds", "For sufficiently large n, O(g) bounds growth above by a constant multiple of g, Ω(g) bounds it below and Θ(g) supplies both bounds. For n ≥ 1, 3n + 2 lies between 3n and 5n, so its tight order is Θ(n). A valid upper bound need not be tight."),
            ("Add and multiply carefully", "Two consecutive linear scans still take Θ(n) time. Two nested loops each running n times execute their inner statement n² times. If the inner length changes with the outer index, write a sum. Repeated halving produces logarithmic growth."),
            ("Keep space separate", "An algorithm can take quadratic time and only constant auxiliary space. Include temporary arrays and live recursion frames in space estimates. An earlier return may improve the best case without changing the worst case."),
        ],
        """#include <stdbool.h>
#include <stddef.h>

bool has_duplicate(const int *a, size_t n) {
    for (size_t i = 0; i < n; ++i)
        for (size_t j = i + 1; j < n; ++j)
            if (a[i] == a[j]) return true;
    return false;
}""",
        ("How many comparisons does has_duplicate make on 100 distinct keys? What if the first two are equal?", [
            "For i = 0 there are 99 later keys. For i = 1 there are 98, and the final key has no successor.",
            "The sum 99 + 98 + … + 1 is 100 × 99 / 2 = 4,950 comparisons. In general it is n(n − 1)/2.",
            "Distinct inputs force the full scan, making worst-case time Θ(n²). Two indices use Θ(1) extra space.",
            "Equal first keys cause an immediate return after one comparison. Best-case time for n ≥ 2 is Θ(1).",
        ]),
        ("Count all unordered pairs for four distinct keys. Why does no pair recur?", [
            (["4", "9", "2", "6"], [0, 1], "Compare indices (0,1). Only the larger index will advance next."),
            (["4", "9", "2", "6"], [0, 2], "Compare (0,2). The running count is two."),
            (["4", "9", "2", "6"], [0, 3], "Compare (0,3). Index 0 is finished."),
            (["4", "9", "2", "6"], [1, 2], "Compare (1,2). The condition j > i prevents checking (1,0)."),
            (["4", "9", "2", "6"], [1, 3], "Compare (1,3). Five pairs have been checked."),
            (["4", "9", "2", "6"], [2, 3], "Compare (2,3). All 4 × 3 / 2 = 6 pairs differ."),
        ]),
        [
            ("Give a tight bound for 9n² + 80n + 10.", "For n ≥ 1 the expression lies between 9n² and 99n². Both bounds have order n², so the result is Θ(n²)."),
            ("A loop starts with n = 64 and halves n using integer division while n > 1. How many iterations occur?", "The values after each iteration are 32, 16, 8, 4, 2 and 1. There are six iterations, equal to log₂ 64."),
            ("Do two nested loops always take quadratic time? Consider an outer loop with n iterations and an inner loop with exactly eight.", "There are 8n inner executions, giving Θ(n) time for constant work per execution. The inner count is independent of input size."),
        ],
    ),
    L(
        "Amortized analysis",
        "Appending a value to a growing vector sometimes copies every existing value. Yet a million appends can still require only a few million writes. Account for the expensive resizes across a whole sequence.",
        [
            ("Distinguish length and capacity", "Length counts stored elements. Capacity counts allocated positions. When length equals capacity, allocate a larger block, preserve the old elements and append the new one. Doubling reserves unused space in exchange for fewer future copies."),
            ("Set a cost model", "Charge one write per appended element and one per copied element. Assume every growth moves the block. A single append at capacity n can take Θ(n) time. A successful append with spare room costs one write."),
            ("Sum over the sequence", "Starting empty with capacity 1, the counts copied before n appends are powers of two smaller than n. Their sum is less than 2n. Adding n new writes gives fewer than 3n writes in total. Amortized cost is O(1) per append, with no probability assumption."),
            ("Avoid repeated resizing", "Growing by a single slot creates a sum 1 + 2 + … + (n − 1), which is quadratic. When deletion is allowed, shrinking immediately at half full can cause alternating growth and shrinkage. A lower threshold such as one quarter gives the vector time to absorb changes."),
        ],
        """#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>

typedef struct { int *a; size_t n, cap; } Vector;

// Start with Vector v = {0}; free(v.a) at the end.
bool append(Vector *v, int x) {
    if (v->n == v->cap) {
        if (v->cap > SIZE_MAX / sizeof(int) / 2)
            return false;
        size_t cap = v->cap ? 2 * v->cap : 1;
        int *p = realloc(v->a, cap * sizeof *p);
        if (!p) return false;
        v->a = p;
        v->cap = cap;
    }
    v->a[v->n++] = x;
    return true;
}""",
        ("A vector begins empty with capacity 1. Count writes for nine appends if every resize copies the previous elements.", [
            "Grow just before insertions 2, 3, 5 and 9. The corresponding new capacities are 2, 4, 8 and 16.",
            "Those growths copy 1 + 2 + 4 + 8 = 15 elements.",
            "The nine inserted values cost nine more writes. Total cost is 24 writes, or 24/9 ≈ 2.67 per append.",
            "The ninth append alone costs nine writes. Amortized analysis allows an individual operation to be expensive.",
        ]),
        ("Watch the spare slots appear as values A through E arrive.", [
            (["A"], [0], "Append A at capacity 1. Cumulative cost is one write."),
            (["A", "B"], [0, 1], "Grow to 2, copy A and add B. Total cost is three writes."),
            (["A", "B", "C", "·"], [0, 1, 2], "Grow to 4 and write three entries. Total cost is six."),
            (["A", "B", "C", "D"], [3], "D fits the reserved space. Total cost is seven."),
            (["A", "B", "C", "D", "E", "·", "·", "·"], [0, 1, 2, 3, 4], "Grow to 8, copy four entries and append E. Twelve writes have placed five values."),
        ]),
        [
            ("At length 6 and capacity 8, which future append first forces growth?", "Appends 7 and 8 fit. Append 9 first forces growth, provided there are no intervening deletions."),
            ("How many element copies occur over 16 appends starting with capacity 1 and doubling on overflow?", "Copy 1, 2, 4 and 8 elements, totalling 15. A seventeenth append would trigger another 16 copies."),
            ("A program requires every append to finish within a fixed time. Is the amortized bound by itself enough?", "No. A growth can still copy all current elements. Reserve a known maximum in advance or design incremental migration with a bounded amount of copying per operation."),
        ],
    ),
    L(
        "Array addresses in one and two dimensions",
        "An image uses a grid of pixels, but RAM supplies a sequence of addresses. A single multiplication lets the processor find a row, and a second offset selects the pixel within it.",
        [
            ("Start with a base address", "In a one-dimensional C array a, the address of a[i] is the base plus i × sizeof a[0] bytes. C pointer arithmetic already scales by the element size. Writing a + i * sizeof(int) for an int array would scale the offset twice."),
            ("Derive row-major order", "For T a[R][C], consecutive elements in a row are adjacent. Reaching a[r][c] skips r complete rows and c elements. The byte displacement is (r × C + c) × sizeof(T). Changing the row stride changes the answer even if the same coordinate is requested."),
            ("Respect C bounds", "Validate 0 ≤ r < R and 0 ≤ c < C independently. Although the next row may occupy the next bytes, a[0][C] is an invalid access. An array of separately allocated row pointers need not be contiguous, so the single base formula does not apply to it."),
            ("Choose a traversal", "Scanning columns inside a loop over rows usually reads nearby locations and makes good use of cache lines. A column-major layout instead stores the elements of each column together, giving offset c × R + r in elements."),
        ],
        """#include <stddef.h>
#include <stdbool.h>

// Each row has four integers. rows is the actual count.
bool pixel(const int a[][4], size_t rows,
           size_t r, size_t c, int *out) {
    if (!a || !out || r >= rows || c >= 4)
        return false;
    *out = a[r][c];
    return true;
}""",
        ("A 5 × 7 row-major array of two-byte values begins at byte address 2000. Find the address of [3][4] using zero-based indexing.", [
            "Three earlier rows contain 3 × 7 = 21 values.",
            "Skip four more values in row 3. The element offset is 25.",
            "Multiply by two bytes and add the base. The address is 2000 + 50 = 2050.",
            "Check by reversing the calculation. Dividing 25 by 7 gives quotient 3 and remainder 4.",
        ]),
        ("Locate a[1][2] in a 2 × 3 array beginning at 100, with four bytes per entry.", [
            (["0,0", "0,1", "0,2", "1,0", "1,1", "1,2"], [0], "The first cell starts at byte 100."),
            (["0,0", "0,1", "0,2", "1,0", "1,1", "1,2"], [0, 1, 2], "One complete row takes three entries, or twelve bytes."),
            (["100", "104", "108", "112", "116", "120"], [3], "The second row starts at 100 + 12 = 112."),
            (["100", "104", "108", "112", "116", "120"], [5], "Move two more entries. Element [1][2] starts at 120 and occupies bytes 120 through 123."),
        ]),
        [
            ("An array of four-byte elements starts at address 800. Which address holds element 6?", "Using zero-based indexing, the displacement is 6 × 4 = 24 bytes. The address is 824."),
            ("A flat buffer represents a matrix with nine columns. What coordinates correspond to offset 38 in elements?", "38 = 4 × 9 + 2, giving row 4 and column 2 if the buffer has at least five rows."),
            ("For a 3 × 5 matrix, compare element offsets of [1][3] under row-major and column-major storage.", "Row-major skips one five-element row and three columns, giving 8. Column-major skips three three-element columns and one row, giving 10."),
        ],
    ),
    L(
        "Insertion and deletion in arrays",
        "A ranked list has a spare slot at its end. A new score belongs in the middle. Moving values in the wrong direction can erase a score before it has been copied.",
        [
            ("Check the contract", "With n live entries and capacity c, insertion is valid at positions 0 through n when n < c. Deletion needs an existing element, so valid positions run from 0 through n − 1. Check these conditions before touching data or updating the length."),
            ("Insert from the right", "Copy index n − 1 into n first and work towards position p. At each step the source is still intact and the suffix already copied is in its final position. Store the new value at p and increment length once."),
            ("Delete from the left", "Save the removed value if the caller needs it. Copy a[p + 1] to a[p], then continue towards the right. Decrement length. The old final slot can contain a stale duplicate, but it no longer belongs to the logical sequence."),
            ("Account for movement", "Insertion shifts n − p entries and deletion shifts n − p − 1. Both are Θ(n) near the front and Θ(1) at the end with spare capacity. C's memmove supports overlapping ranges. If order is irrelevant, deletion can instead fill the gap from the last slot."),
        ],
        """#include <stdbool.h>
#include <stddef.h>

bool insert(int *a, size_t *n, size_t cap,
            size_t p, int value) {
    if (!a || !n || *n >= cap || p > *n)
        return false;
    for (size_t j = *n; j > p; --j)
        a[j] = a[j - 1];
    a[p] = value;
    ++*n;
    return true;
}

bool erase(int *a, size_t *n, size_t p) {
    if (!a || !n || p >= *n) return false;
    for (size_t j = p; j < *n - 1; ++j)
        a[j] = a[j + 1];
    --*n;
    return true;
}""",
        ("Insert 7 at index 2 in [2, 4, 8, 9] with capacity 5. Then delete the entry at index 1.", [
            "Move 9 to slot 4 before moving 8 to slot 3. Two shifts create a gap at index 2.",
            "Place 7 in the gap. The five live entries are [2, 4, 7, 8, 9].",
            "Remove 4 by shifting 7, 8 and 9 left one position each.",
            "Set length to four. The live sequence is [2, 7, 8, 9] and the two operations made five shifts.",
        ]),
        ("Where should the first copy go when inserting B at index 1?", [
            (["A", "C", "D", "E", "·"], [1], "Index 1 is occupied. Slot 4 is available."),
            (["A", "C", "D", "E", "E"], [3, 4], "Copy E to the spare slot. E's old position may now be overwritten."),
            (["A", "C", "D", "D", "E"], [2, 3], "Copy D from index 2 into index 3."),
            (["A", "C", "C", "D", "E"], [1, 2], "Preserve C in index 2. Index 1 is now safe to replace."),
            (["A", "B", "C", "D", "E"], [1], "Write B, then increase the logical length from four to five."),
        ]),
        [
            ("How many elements move when inserting at index 6 in a length-6 array with spare capacity?", "Zero. Index 6 is the first unused slot. The operation writes the new value and updates length."),
            ("Delete position 2 in a length-9 array while preserving order. Which original indices move?", "Indices 3 through 8 move one position left. There are 9 − 2 − 1 = 6 shifts."),
            ("Why is a loop with unsigned j and condition j >= p dangerous when p is zero?", "After j reaches zero, decrementing wraps it to a very large value. Use a destination index starting at n, test j > p, and copy from j − 1."),
        ],
    ),
    L(
        "Searching arrays and building frequency tables",
        "A survey records satisfaction scores from 1 to 5. Finding the first 4 and counting all 4s sound similar. One can stop at the first hit, while the other must account for every response.",
        [
            ("Search an unsorted array", "Scan from left to right. Before position i, none of the preceding entries matches. A match at i is therefore the first occurrence. Returning n for absence is unambiguous because valid indices are smaller than n, including when the array is empty."),
            ("Use order when available", "Linear search takes one comparison in the best case and n in the worst. With ascending order, a scan may stop when an entry exceeds the key. Binary search can halve the candidate range in each step, provided the data is ordered and middle entries are directly accessible."),
            ("Trade storage for repeat queries", "For a small dense domain of k possible keys, allocate k counters and increment one for each response. Initialisation and counting take Θ(k + n) time and Θ(k) extra space. Each later frequency lookup takes constant time. A sparse range with billions of possible keys may call for a dictionary instead."),
            ("Protect the index", "Map score s to index s − 1 only after validating the range 1 through 5. Treat invalid input explicitly. Counters of type size_t can hold the number of elements processed in one pass over an addressable array."),
        ],
        """#include <stddef.h>

size_t first(const int *a, size_t n, int key) {
    for (size_t i = 0; i < n; ++i)
        if (a[i] == key) return i;
    return n;
}

// The caller supplies five counters.
size_t tally(const int *a, size_t n, size_t count[5]) {
    for (size_t j = 0; j < 5; ++j) count[j] = 0;
    size_t invalid = 0;
    for (size_t i = 0; i < n; ++i) {
        int s = a[i];
        if (s >= 1 && s <= 5) ++count[s - 1];
        else ++invalid;
    }
    return invalid;
}""",
        ("For [3, 1, 4, 3, 9, 4, 5], find the first 4 and the most common valid scores.", [
            "Compare 3, 1 and 4. The first 4 occurs at index 2 after three comparisons.",
            "Map 1 through 5 to five counters. Exclude 9 and record one invalid response.",
            "The counters finish at [1, 0, 2, 2, 1]. Their sum is six, matching seven responses minus one invalid value.",
            "Scores 3 and 4 tie for maximum frequency. Declaring a single winner would require a tie-breaking rule.",
        ]),
        ("Build a histogram for scores 2, 5, 2, 0 and 1. Each slot is labelled score=count.", [
            (["1=0", "2=0", "3=0", "4=0", "5=0"], [], "Initialise all five counters before processing input."),
            (["1=0", "2=1", "3=0", "4=0", "5=0"], [1], "Score 2 maps to counter index 1."),
            (["1=0", "2=1", "3=0", "4=0", "5=1"], [4], "Score 5 increments the last counter."),
            (["1=0", "2=2", "3=0", "4=0", "5=1"], [1], "The second 2 increments the same counter again."),
            (["1=0", "2=2", "3=0", "4=0", "5=1"], [], "Reject 0 before computing an array index. One response is invalid."),
            (["1=1", "2=2", "3=0", "4=0", "5=1"], [0], "Score 1 increments index 0. Four valid responses are represented."),
        ]),
        [
            ("What does first return for key 7 in [2, 5, 2]?", "It compares all three entries and returns the sentinel 3, equal to the length. The caller must check the result before indexing."),
            ("A score table holds [2, 0, 3, 1, 4] for scores 1 through 5. Compute the mean.", "There are 10 scores and a weighted total of 1×2 + 3×3 + 4×1 + 5×4 = 35. The mean is 3.5."),
            ("You must answer 500 frequency queries on 10,000 values in the range 0 through 99. Compare full scans with a counter array.", "Full scans inspect 5,000,000 values. A histogram initialises 100 counters, processes 10,000 values and makes 500 counter reads. It uses 100 additional counters but preserves no positions."),
        ],
    ),
    L(
        "Records and nested structures",
        "A student result combines a roll number, a submission date and two component marks. If each field lives in a separate array, sorting one array by mistake can attach marks to the wrong person. A C structure keeps the fields of a record together.",
        [
            ("Group related fields", "A struct stores named members that may have different types. An array of these records groups each student's data into one element. A nested structure gives related fields, such as day, month and year, their own type and reusable validation routine."),
            ("Access and update", "Use record.field for an object and pointer->field for a pointer to an object. A nested expression like p->submitted.month selects the date and then its month. Validate that p points to a live object before dereferencing it."),
            ("Distinguish value and reference", "Assigning a structure copies its member values, including nested records and embedded arrays. A pointer member copies the address, so both copies can refer to the same allocation. Decide who owns that allocation before making a copy."),
            ("Measure actual layout", "A compiler may insert padding between fields and at the end to satisfy alignment. Use sizeof for array strides and offsetof from stddef.h for member offsets. Different systems can use different layouts, so raw struct bytes are a fragile file format."),
        ],
        """#include <stdbool.h>

typedef struct { int day, month, year; } Date;
typedef struct {
    int roll;
    Date submitted;
    int quiz, lab;
} Result;

bool set_marks(Result *p, int quiz, int lab) {
    if (!p || quiz < 0 || quiz > 20 ||
        lab < 0 || lab > 30) return false;
    p->quiz = quiz;
    p->lab = lab;
    return true;
}

Result r = {42, {7, 2, 2027}, 16, 23};""",
        ("On a particular machine, a one-byte char is followed by a four-byte int aligned to four, then a two-byte short aligned to two. The structure alignment is four. How large is an array of five such records?", [
            "Place the char at byte 0. Offsets 1 through 3 are padding so that the int can begin at 4.",
            "The int occupies offsets 4 through 7. The short occupies offsets 8 and 9.",
            "Round the occupied length of ten up to the next multiple of four. The record stride is 12 bytes.",
            "Five records require 5 × 12 = 60 bytes. This calculation depends on the stated alignment rules.",
        ]),
        ("Which fields change when a nested record is copied and edited?", [
            (["r #42", "7 Feb", "16", "23"], [0, 1], "The date belongs to record 42. Quiz and lab marks are separate members."),
            (["r 7 Feb", "r 16", "s 7 Feb", "s 16"], [2, 3], "Execute Result s = r. The new record contains its own date and marks."),
            (["r 7 Feb", "r 16", "s 8 Feb", "s 16"], [2], "Assign 8 to s.submitted.day. Record r still contains day 7."),
            (["r 7 Feb", "r 16", "s 8 Feb", "s 18"], [3], "Call set_marks(&s, 18, 23). Only the copy's quiz mark changes value."),
            (["r 7 Feb", "r 16", "s 8 Feb", "s 18"], [3], "A later update with quiz 21 fails validation and changes neither mark."),
        ]),
        [
            ("Write the C expression for the year of the record pointed to by p.", "Use p->submitted.year. The arrow follows p, and the dot selects a field of the embedded Date."),
            ("A Result array starts at address 4000. Its stride is 24 bytes and quiz has offset 16. Find the address of element 3's quiz.", "The fourth record starts at 4000 + 3 × 24 = 4072. Add 16 for the field to obtain 4088."),
            ("A record stores char *name. After copying the record, both copies free their name. What went wrong?", "Assignment copied one address into two records. Two frees target the same allocation. Give the name a single owner or make a separately allocated copy with its own lifetime."),
        ],
    ),
    L(
        "Function pointers and self-referential structures",
        "A list of readings must sometimes be filtered for negative values and sometimes for unusually high ones. Keep one traversal and supply a different test for each request. The list links and the test are both pointers, but they point to different kinds of things.",
        [
            ("Describe a node", "Inside struct Node, the type is still incomplete. A member of type struct Node * can refer to another node because the pointer has a known size. Embedding a full copy of the same type would require an unending sequence of nested objects."),
            ("Read the callback type", "bool (*accept)(int) declares a pointer to a function taking one int and returning bool. Parentheses make the pointer bind to the function declaration. A typedef gives the signature a reusable name and makes a rule record easy to read."),
            ("Pass behaviour as data", "Store the callback in a structure and let the traversal invoke it through the member. Require a compatible function type and a non-null callback. A function pointer is a capability to call code, while next is a link to a data object."),
            ("Preserve traversal safety", "For a finite null-terminated list and a constant-time predicate, the scan takes Θ(n) time and O(1) extra space. The callback receives only a value here. It must not free or rearrange the list through some other alias while traversal is in progress."),
        ],
        """#include <stddef.h>
#include <stdbool.h>

typedef struct Node {
    int value;
    struct Node *next;
} Node;

typedef bool (*Predicate)(int);
typedef struct { Predicate accept; } Rule;

bool negative(int x) { return x < 0; }
bool high(int x) { return x > 30; }

size_t matches(const Node *p, Rule rule) {
    size_t total = 0;
    if (!rule.accept) return 0;
    for (; p; p = p->next)
        if (rule.accept(p->value)) ++total;
    return total;
}
// Example call: matches(head, (Rule){negative})""",
        ("Apply negative and high separately to the list 31 → −4 → 30 → 42 → NULL.", [
            "A Rule containing negative tests x < 0. Only −4 passes, so the first call returns 1.",
            "Replace the callback with high. Both 31 and 42 exceed 30, while 30 itself fails the strict comparison.",
            "The second call returns 2. Both traversals leave all links and values unchanged.",
            "Each call evaluates four predicates. Across the two calls there are eight predicate evaluations.",
        ]),
        ("Trace the callback high on 12 → 36 → 30 → 45.", [
            (["12", "36", "30", "45", "n=0"], [0], "Read 12 from the first node. The test 12 > 30 is false."),
            (["12", "36", "30", "45", "n=1"], [1, 4], "Follow next. The callback accepts 36 and increments the count."),
            (["12", "36", "30", "45", "n=1"], [2], "The boundary value 30 fails the strict test."),
            (["12", "36", "30", "45", "n=2"], [3, 4], "Accept 45. The final link is null."),
            (["12", "36", "30", "45", "n=2"], [4], "Return 2. No node has been modified."),
        ]),
        [
            ("Why is struct Node *next legal inside struct Node?", "The member stores an address with known storage requirements. Defining it does not require the complete node layout yet."),
            ("Write a predicate for even integers, including negative ones.", "bool even(int x) { return x % 2 == 0; } works for positive, zero and negative even values. Store even in the Rule record."),
            ("What if the final node accidentally links back to the first one?", "The stopping condition p == NULL never occurs. Check for a cycle before calling this routine or adopt a circular traversal with a different stopping rule."),
        ],
    ),
    L(
        "Anonymous unions and abstract data types",
        "A data logger stores either a numeric measurement or a single status character in each entry. Reserving space for two separate payloads is unnecessary when just one has meaning. Give clients operations that keep the payload and its identifying tag consistent.",
        [
            ("Represent alternatives", "A union overlays its members in the same region of memory. Its size must accommodate its largest member and any alignment requirements. Writing a new alternative replaces the stored representation. Use a separate enum tag to identify the value the application should read."),
            ("Use C11 anonymous members", "An anonymous union inside a struct has no member name of its own, so an Entry can use e.value and e.status directly. The enclosing struct stores the tag alongside the shared payload. The tag and payload must always describe the same alternative."),
            ("Define an abstract data type", "An ADT specifies permitted values, operations, results and error behaviour. An implementation chooses memory layout and algorithms. For a logger, a numeric accessor can report failure on a status entry and leave its output unchanged."),
            ("Enforce the contract", "Constructors should establish the tag whenever they write the payload. Keep the concrete definition in an implementation file and expose an incomplete type with pointer-based operations when clients must be unable to change fields directly. In this teaching fragment the layout is visible for inspection."),
        ],
        """#include <stdbool.h>

typedef enum { READING, STATUS } Kind;
typedef struct {
    Kind kind;
    union { double value; char status; };
} Entry;

Entry reading(double x) {
    return (Entry){ .kind = READING, .value = x };
}
Entry status(char c) {
    return (Entry){ .kind = STATUS, .status = c };
}
bool get_value(const Entry *e, double *out) {
    if (!e || !out || e->kind != READING)
        return false;
    *out = e->value;
    return true;
}""",
        ("The tag takes four bytes and is aligned to four. A double takes eight bytes aligned to eight and a char takes one. Compare a tagged union with a struct storing tag, double and char consecutively. Both record sizes round up to multiples of eight.", [
            "The union needs eight bytes because the double and char share storage. Place the tag at offset 0 and the union at offset 8 after four bytes of padding.",
            "The union record ends at byte 15, giving a 16-byte stride.",
            "Separate fields place the double at offset 8 and the char at 16. The resulting 17 bytes round up to 24.",
            "Under these assumptions 1,000 union records save 8,000 bytes. Verify actual layouts with sizeof on the target machine.",
        ]),
        ("Can a client accidentally read a status as a temperature through get_value?", [
            (["READING", "22.5", "out=0"], [0, 1], "Construct a numeric entry. The first cell is the tag and the second is the shared payload."),
            (["READING", "22.5", "out=22.5"], [2], "The accessor sees READING and copies the double to the caller."),
            (["STATUS", "'E'", "out=22.5"], [0, 1], "Replace the entry with status('E'). The same payload area now represents a character."),
            (["STATUS", "'E'", "out=22.5"], [0], "The accessor sees STATUS and returns false before reading the double. The caller must check this result."),
        ]),
        [
            ("Why can two fields of a struct hold independent values while two alternatives of a union cannot?", "Structure members have distinct storage. Union alternatives overlap, so writing one can overwrite the bytes of another."),
            ("What does get_value return for status('R') when the previous output was 8.0?", "It returns false and leaves 8.0 untouched. The character R has no effect on the enum tag STATUS."),
            ("A queue changes from an array to linked nodes. Which requirements belong to its ADT?", "The order in which enqueued values leave, empty-queue behaviour and any promised capacity or cost guarantees belong to its contract. Node links and array offsets are implementation choices."),
        ],
    ),
    L(
        "Singly linked lists",
        "A train manifest grows one carriage at a time. The carriages do not need adjacent storage if each tells us where to find the next one. A singly linked list makes that promise explicit in every node.",
        [
            ("Read the links", "A node contains a payload and a pointer to its successor. The head variable points to the first node, and the last node's next link is NULL. An empty list has head == NULL. A well-formed finite chain has no repeated node address, even if its values repeat."),
            ("Traverse with a cursor", "Copy head into a local pointer p. Before each iteration, p is the first node not yet examined. Read the value and then set p to p->next. The cursor can advance without losing the original head or changing any link."),
            ("Compare access costs", "To reach position i from the head, follow i links. Looking up an arbitrary position can cost Θ(n) time. An array can jump directly to a known index. Linked nodes use extra memory for pointers and may require more cache misses, but need no contiguous block."),
            ("Handle an absent result", "A search can return the first matching node or NULL. The returned pointer is a borrowed view. Once an owner deletes that node, callers must stop using the old pointer even if a later allocation reuses its address."),
        ],
        """#include <stddef.h>

typedef struct Node {
    int key;
    struct Node *next;
} Node;

const Node *find(const Node *p, int key) {
    while (p && p->key != key)
        p = p->next;
    return p;
}""",
        ("Head contains address 420. The records at 420, 160 and 800 hold (6,160), (9,800) and (6,NULL). Which node does find(head, 9) return?", [
            "Dereference address 420 to read key 6. It differs from the target.",
            "The next field contains 160. Move there even though it is numerically smaller than 420.",
            "The second key is 9, so return the pointer to address 160 after two key comparisons.",
            "A search for 6 would return the first node at 420. An unsuccessful search would examine all three nodes.",
        ]),
        ("Follow the cursor to find 27. Cell labels show an address and its key.", [
            (["40·8", "12·14", "90·27", "∅"], [0], "Head is 40. Its key 8 differs from 27, so inspect its next link."),
            (["40·8", "12·14", "90·27", "∅"], [1], "The link from address 40 leads to address 12. Key 14 does not match."),
            (["40·8", "12·14", "90·27", "∅"], [2], "The link from address 12 leads to 90. Key 27 matches."),
            (["head 40", "p 90", "key 27"], [1, 2], "Return the cursor at 90. The head still points to 40."),
        ]),
        [
            ("How many next links must be followed to visit the fifth node from the head?", "Four. The initial head pointer already reaches the first node."),
            ("Why does the order of the two conditions in find matter?", "C evaluates && from left to right and skips the second operand when the first is false. Testing p first prevents dereferencing NULL."),
            ("A node takes 16 bytes including padding. A list holds 250 int keys of four bytes each. Compare its node storage with an array of the keys.", "Nodes take 4,000 bytes versus 1,000 bytes for the array. The difference of 3,000 bytes excludes head storage and any allocator overhead."),
        ],
    ),
    L(
        "Inserting and deleting nodes",
        "A waiting list must accept a new first entry and later remove a cancelled request. Both changes are easier when we track the pointer that leads into a node. That pointer can be the head variable or a predecessor's next field.",
        [
            ("Find the incoming link", "A Node ** can hold the address of a Node * variable. Start with &head and advance to &current->next. At every step *link names the current node. Assigning to *link updates the caller's head or the appropriate predecessor in the same way."),
            ("Insert without losing the suffix", "Allocate a new node and handle failure before changing the existing list. Store the old destination in the new node's next field. Only then redirect the incoming link to the new node. This order keeps the suffix reachable."),
            ("Detach before freeing", "Save the victim pointer, redirect its incoming link to its successor and then free the victim. Reading victim->next after free is invalid. The example assumes heap-allocated, uniquely owned nodes with no separate payload allocation."),
            ("Charge search separately", "Insertion or removal through a known incoming link takes a constant number of pointer changes. Finding a matching key may require a full traversal. If a separate tail pointer or length is maintained, that metadata must change as well."),
        ],
        """#include <stdbool.h>
#include <stdlib.h>

typedef struct Node { int key; struct Node *next; } Node;

bool insert_here(Node **link, int key) {
    Node *p = malloc(sizeof *p);
    if (!p) return false;
    *p = (Node){key, *link};
    *link = p;
    return true;
}

bool remove_first(Node **link, int key) {
    while (*link && (*link)->key != key)
        link = &(*link)->next;
    if (!*link) return false;
    Node *victim = *link;
    *link = victim->next;
    free(victim);
    return true;
}""",
        ("Delete the first 5 from 2 → 5 → 5 → 8 using an incoming link.", [
            "Start at &head. The first key is 2, so advance link to the address of that node's next field.",
            "The destination is the first 5. Save its address as victim. Its successor is the second 5.",
            "Set *link to victim->next. The node containing 2 now leads directly to the second 5.",
            "Free only victim. The chain is 2 → 5 → 8, and the first matching node has been removed.",
        ]),
        ("Insert X between A and B, then remove X. Which pointer keeps B reachable?", [
            (["head→A", "A→B", "B→∅"], [1], "The link to edit is A.next."),
            (["head→A", "A→B", "X→B", "B→∅"], [2], "Allocate X and save A's original successor in X.next."),
            (["head→A", "A→X", "X→B", "B→∅"], [1], "Publish X through A.next. The chain now includes X."),
            (["head→A", "A→B", "X→B", "B→∅"], [1, 2], "To remove X, retain a pointer to it and make A bypass it."),
            (["head→A", "A→B", "B→∅"], [1, 2], "Free the detached X. B is still reachable through A."),
        ]),
        [
            ("What does insert_here(&head, 4) do when head is NULL?", "On successful allocation the new node has key 4 and a null successor. Head now points to the only node."),
            ("What can go wrong if you set *link = p before p->next = *link?", "Both expressions then refer to p, so p points to itself. The previous suffix may lose its only incoming reference."),
            ("You remove the sole node from a list with head, tail and length. What should the three fields become?", "Set head and tail to NULL and length to zero. Save the original node before clearing the fields and release it exactly once."),
        ],
    ),
    L(
        "Reversing and joining lists",
        "A log arrives newest first. To print events in time order without allocating another list, reverse the links in place. At each step one temporary pointer protects the unread part of the log.",
        [
            ("Divide the chain", "Keep prev at the head of the already reversed prefix and cur at the head of the untouched suffix. Together the two disjoint chains contain every original node. Initially prev is NULL and cur is the original head."),
            ("Move one node", "Save cur->next before redirecting it towards prev. Promote cur to the new prefix head and continue from the saved successor. The old first node becomes the final tail because its new next field was set to NULL."),
            ("Join with a clear ownership rule", "For two disjoint acyclic lists, connect the last node of the first to the head of the second. When the first list is empty, adopt the second head directly. Transfer ownership by clearing the old second head. Joining overlapping lists can create a cycle."),
            ("Account for the endpoints", "Reversal uses one pass, Θ(n) time and O(1) extra space. Joining needs Θ(n) time to find the first list's tail if only heads are available. A maintained tail link makes the join constant-time, provided empty cases and the new tail are handled."),
        ],
        """#include <stddef.h>
typedef struct Node { int key; struct Node *next; } Node;

Node *reverse(Node *cur) {
    Node *prev = NULL;
    while (cur) {
        Node *rest = cur->next;
        cur->next = prev;
        prev = cur;
        cur = rest;
    }
    return prev;
}

// Owners must be distinct and chains disjoint.
void join(Node **first, Node **second) {
    while (*first) first = &(*first)->next;
    *first = *second;
    *second = NULL;
}""",
        ("Reverse 1 → 4 → 7, then append 9 → 12. Which original nodes become the head and the tail?", [
            "Move 1 to the reversed prefix, making its next pointer NULL.",
            "Move 4 and then 7 to the front. The first chain is now 7 → 4 → 1.",
            "Connect the old head 1 to 9. Transfer ownership of the second chain to the first.",
            "The result is 7 → 4 → 1 → 9 → 12. Its head is the original 7 and its tail is the original 12.",
        ]),
        ("Reverse A → B → C. Each cell shows a node's outgoing link.", [
            (["A→B", "B→C", "C→∅"], [0], "The reversed prefix is empty. Save B before touching A.next."),
            (["A→∅", "B→C", "C→∅"], [0], "Reverse A's link. The prefix starts at A and the suffix at B."),
            (["A→∅", "B→A", "C→∅"], [1], "Save C and make B point to A. The prefix is B → A."),
            (["A→∅", "B→A", "C→B"], [2], "Save the null successor of C, then make C point to B."),
            (["C", "B", "A", "∅"], [0], "There is no unread suffix. Return C as the new head."),
        ]),
        [
            ("What does reverse(NULL) return?", "The loop is skipped and prev is still NULL. The empty list remains empty."),
            ("Why can head = reverse(head) be essential even if every link was reversed correctly?", "The old head is now the tail. Keeping the old pointer alone would expose only that final node and lose access to the new head."),
            ("Two lists end in the same final node T. What happens if you connect T to the second head?", "The second head already has a path to T. The new edge closes a cycle. Enforce disjoint ownership before joining."),
        ],
    ),
    L(
        "Doubly linked lists",
        "A playlist supports both previous and next. Finding the previous song in a singly linked list could require another scan from the start. A backward pointer makes the operation local at the cost of another link to maintain.",
        [
            ("Check both directions", "For every edge x.next = y between actual nodes, y.prev must be x. The head's prev and the tail's next are NULL in a linear doubly linked list. An empty list has both endpoints NULL."),
            ("Insert between neighbours", "To place X between A and B, first set X.prev to A and X.next to B. Set A.next and B.prev to X. If either neighbour is absent, change the corresponding endpoint. All four relations must agree before another operation inspects the list."),
            ("Remove a known node", "Capture its predecessor and successor before freeing it. Link the neighbours in both directions, substituting the head or tail variable when a neighbour is missing. Removing the only node executes both endpoint updates."),
            ("Evaluate the trade-off", "Removing an already located node takes O(1) time and requires no search for a predecessor. Searching by value still costs O(n). A cache can use a separate key-to-node index for fast location and this list to maintain recency order."),
        ],
        """#include <stdlib.h>
typedef struct Node {
    int key;
    struct Node *prev, *next;
} Node;
typedef struct { Node *head, *tail; } List;

// x must be an allocated member of this list.
void erase_node(List *list, Node *x) {
    Node *a = x->prev;
    Node *b = x->next;
    if (a) a->next = b;
    else list->head = b;
    if (b) b->prev = a;
    else list->tail = a;
    free(x);
}""",
        ("Remove B from A ⇄ B ⇄ C, then remove A. Track both endpoints.", [
            "B's neighbours are A and C. Store A.next = C and C.prev = A, then free B.",
            "The endpoints remain head = A and tail = C. A forward scan sees A, C and a reverse scan sees C, A.",
            "A has no predecessor, so move head to C. Set C.prev to NULL and free A.",
            "Head and tail now both refer to C. Both of C's links are NULL.",
        ]),
        ("Insert X between P and Q. At which point is the backward traversal consistent?", [
            (["P.next→Q", "Q.prev→P"], [0, 1], "The first cell shows P.next and the second Q.prev. They agree."),
            (["P.next→Q", "X.prev→P", "X.next→Q", "Q.prev→P"], [1, 2], "Initialise X.prev to P and X.next to Q while X is detached."),
            (["P.next→X", "X.prev→P", "X.next→Q", "Q.prev→P"], [0], "P.next now leads to X. A reverse walk from Q would still skip X."),
            (["P.next→X", "X.prev→P", "X.next→Q", "Q.prev→X"], [3], "Set Q.prev to X. Forward and reverse walks agree again."),
        ]),
        [
            ("Which links must be NULL in a nonempty linear doubly linked list?", "The head has no predecessor and the tail has no successor. Therefore head->prev and tail->next are NULL."),
            ("A forward scan sees A, B, C. A reverse scan sees C, A. Which field is suspect?", "C.prev appears to point to A instead of B. Check that B.next == C and C.prev == B."),
            ("You know the index i and the length n. How many links are needed if you start from the nearer end?", "For zero-based i, the distances are i from the head and n − 1 − i from the tail. Take their minimum. The middle still requires Θ(n) steps."),
        ],
    ),
    L(
        "Circular linked lists",
        "Three processes share one processor in round-robin order. After the last process receives a turn, the first must be next again. A circular list records that wraparound as an ordinary link.",
        [
            ("Represent the ring", "In a nonempty singly linked ring, tail->next is the head. A singleton points to itself. A NULL tail denotes an empty ring. This representation gives direct access to both the front and the final node with one external pointer."),
            ("Stop after one circuit", "Save the start address and process its node before testing whether the cursor has returned. A do-while loop fits this contract. Compare node identities because two different processes can have the same priority or name."),
            ("Append or rotate", "Insert a new node between the old tail and head, then make the new node the tail. To move the front process to the back without removing it, advance the tail pointer once. Both operations are O(1) on this representation."),
            ("Remove the front safely", "If the front is the tail, set tail to NULL. Otherwise bypass the old front by changing tail->next. Release the removed node only after the ring is repaired. A malformed ring may never return to the saved start, so validate it when accepting untrusted links."),
        ],
        """#include <stddef.h>
typedef struct Node { int key; struct Node *next; } Node;

// x is a fresh detached node.
Node *append_ring(Node *tail, Node *x) {
    if (!tail) x->next = x;
    else {
        x->next = tail->next;
        tail->next = x;
    }
    return x;
}

size_t ring_size(const Node *tail) {
    if (!tail) return 0;
    const Node *p = tail;
    size_t n = 0;
    do {
        ++n;
        p = p->next;
    } while (p != tail);
    return n;
}""",
        ("Jobs A, B and C require 3, 1 and 2 time units. Give each active job one unit per turn, starting at A. Remove a job as soon as it finishes.", [
            "A uses one unit and has two left. Rotate to B. B uses its only unit and leaves the ring.",
            "C uses one unit and has one left. The next job is A.",
            "A uses one more unit and has one left. C then finishes and leaves the ring.",
            "Only A remains. Its last turn empties the ring. The service order was A, B, C, A, C, A.",
        ]),
        ("How can one tail pointer rotate the schedule A, B, C?", [
            (["A", "B", "C"], [0], "Tail is C. Its successor A is the current front."),
            (["A", "B", "C"], [1], "After serving A, move tail to A. B is now first."),
            (["A", "B", "C"], [2], "After serving B, move tail to B. C becomes first."),
            (["A", "B", "C"], [0], "After serving C, tail returns to C. A becomes first again without changing a node's link."),
        ]),
        [
            ("What does tail->next equal in a singleton ring?", "It is tail itself. The one node is both the first and last member."),
            ("Why can a traversal that stops at NULL run forever on a valid nonempty ring?", "Every node has a non-null successor. Save the start pointer and stop on returning to it after at least one visit."),
            ("Appending D to A → B → C → A leaves tail pointing to C by mistake. If C.next now points to D and D.next to A, which node is served first?", "A queue represented by tail->next will serve D first. Set tail to D so that A remains at the front."),
        ],
    ),
    L(
        "Header lists and sentinels",
        "An ordered registration list needs frequent insertions, including before the first participant. A permanent header gives every data node a predecessor. The same splice now works at the front and in the middle.",
        [
            ("Give the header a role", "A header list begins with a special node that is not a user record. It can hold metadata such as a count or simply provide a stable starting point. In a linear header list the header's next field is NULL when the list is empty."),
            ("Recognise a sentinel", "A sentinel is a permanent boundary object used to simplify tests. In a circular header list the header is also the end marker. Empty means header.next points to the header itself. Test the sentinel's address, since any chosen numeric key might also be valid data."),
            ("Maintain the boundary", "To insert a key in order, stop at the predecessor of the first key at least as large, or at the last node if none qualifies. Examine whether next is the header before reading the next key. Insert a fresh data node and leave the header in place."),
            ("Respect identity and lifetime", "A circular sentinel must remain at a stable address for as long as links point back to it. Copying the containing structure by value can leave links aimed at the original header. Release data nodes separately and never free an embedded header as if it were an allocated node."),
        ],
        """#include <stdlib.h>
#include <stdbool.h>
typedef struct Node { int key; struct Node *next; } Node;

// Initialise once with Node h = {0, &h};
bool insert_sorted(Node *h, int key) {
    Node *p = h;
    while (p->next != h && p->next->key < key)
        p = p->next;
    Node *x = malloc(sizeof *x);
    if (!x) return false;
    *x = (Node){key, p->next};
    p->next = x;
    return true;
}""",
        ("Insert 2, then 8, then 5 into an initially empty circular header list H.", [
            "H.next initially refers to H. Insert 2 after H and link it back to H.",
            "For 8, advance past 2. Stop at the header boundary and splice 8 between 2 and H.",
            "For 5, advance past 2 but stop before 8. Save the link to 8 in the new node and point 2 at 5.",
            "The circuit is H → 2 → 5 → 8 → H. A length query must report three data records.",
        ]),
        ("Remove the first real node twice. Does the header survive?", [
            (["H→4", "4→7", "7→H"], [0, 1], "H is a sentinel. The first data node holds 4."),
            (["H→7", "4→7", "7→H"], [0], "Point H.next at 7, preserving a separate pointer to the detached 4."),
            (["H→7", "7→H"], [1], "Release the node containing 4. The only remaining data node is 7."),
            (["H→H", "7→H"], [0], "Bypass 7. The header once again links to itself."),
            (["H→H"], [0], "Free 7. Detect the empty list by identity before another deletion."),
        ]),
        [
            ("How do you distinguish an empty linear header list from an empty circular header list?", "The linear header points to NULL. The circular header points back to itself."),
            ("A circular list with one header takes six link traversals to return from the header to itself. How many data nodes does it contain?", "The ring has six nodes in total. Subtract the permanent header to obtain five data nodes."),
            ("Where does insert_sorted place a new key 7 if two existing nodes already contain 7? How would you preserve insertion order among equal keys?", "The strict comparison stops before the first 7. Change it to <= so that traversal passes all existing equal keys before inserting. Keep the sentinel check first."),
        ],
    ),
    L(
        "Generalized linked lists",
        "A menu contains individual dishes and groups of submenus. Flattening it into one chain loses the groups. A generalized list allows each element to be an atom or a nested list, so it can represent the menu's structure directly.",
        [
            ("Separate siblings from children", "Each node has a next pointer to its sibling and a tag choosing either an atomic payload or a child pointer to a sublist. A null child represents an empty sublist. A null next ends the current sequence. The tag tells us which meaning applies."),
            ("Define what is being counted", "The top-level length counts each immediate element once, including an entire sublist as one element. An atom count adds the leaves across every nesting level. Define the depth of an empty list and of a flat list as one, with each surrounding list adding one level."),
            ("Traverse recursively", "Iterate over siblings. Count one for an atom or recurse into a sublist, then continue with the next sibling. For an acyclic, unshared representation containing N nodes and maximum nesting depth d, this takes Θ(N) time and O(d) stack space."),
            ("Decide how sharing works", "If two parents reuse a child list, a plain traversal counts that child once per occurrence. Counting distinct allocated nodes requires tracking visited addresses. Recursive destruction also needs an ownership policy to avoid freeing shared children twice."),
        ],
        """#include <stddef.h>
typedef enum { ATOM, LIST } Kind;
typedef struct Item {
    Kind kind;
    union { char atom; struct Item *child; };
    struct Item *next;
} Item;

// Assumes finite, unshared lists.
size_t atoms(const Item *p) {
    size_t n = 0;
    for (; p; p = p->next) {
        if (p->kind == ATOM) ++n;
        else n += atoms(p->child);
    }
    return n;
}""",
        ("Find the length, atom count and depth of (a, (b, (c, d)), (), e).", [
            "The immediate elements are a, the list beginning with b, the empty list and e. Top-level length is four.",
            "The list (c, d) contributes two atoms. Its parent adds b to give three atoms.",
            "The empty list contributes zero. Adding a and e gives five atoms overall.",
            "The deepest path enters the outer list, then (b, (c, d)), then (c, d). Under our convention the depth is three.",
        ]),
        ("Trace the leaf count of (x, (y, z), (), w).", [
            (["x", "(y,z)", "()", "w"], [0], "Count x at the outer level. Running total is one."),
            (["x", "(y,z)", "()", "w"], [1], "The next item is tagged LIST. Pause the outer scan and follow its child."),
            (["y", "z"], [0, 1], "The child scan counts two atoms and returns 2."),
            (["x", "(y,z)", "()", "w"], [2], "The outer total is now three. The empty child returns zero."),
            (["x", "(y,z)", "()", "w"], [3], "Count w and return four. No parentheses count as atoms."),
        ]),
        [
            ("What are the top-level length and atom count of ((), ())?", "Two empty sublists make two immediate elements. Neither contains an atom, so the atom count is zero."),
            ("Give the depth of ((a), (b, (c))) when a flat list has depth one.", "The deepest atom c lies in (c), inside (b, (c)), inside the outer list. The depth is three."),
            ("A sublist (p, q) is referenced twice by one parent and has no other references. How many atom occurrences and distinct atom nodes are there?", "A traversal by occurrence counts p and q twice, giving four. Only two atom nodes were allocated. A destructor must release each only once."),
        ],
    ),
    L(
        "Skip lists",
        "A sorted linked list still requires a long walk to reach a key near the end. A skip list adds sparse lanes that cross many nodes at once. A search moves right until it would overshoot, then drops one level.",
        [
            ("Build nested sorted levels", "Level 0 contains every key in increasing order. Each higher level contains a subset of the one below it. A node promoted to level k has forward links for levels 0 through k. A header with every level gives search a common starting point."),
            ("Find the predecessor", "At the highest occupied level, follow forward links while the next key is strictly less than the target. Drop one level at the same node. The level-0 successor at the end is the first key at least as large as the target, or NULL."),
            ("Update the search path", "Save the final predecessor at each level in an update array. To insert, give the new node a randomly chosen height and splice it into each participating lane. To delete, redirect only those predecessor links that point to the victim. Decide how duplicates are treated before updating."),
            ("Interpret expected bounds", "With independent promotion probability 1/2 and a suitable height limit growing with n, the expected tower size is at most 1 + 1/2 + 1/4 + … = 2 links. Expected total link space is O(n) and expected search time is O(log n). An unlucky set of promotions can still give a linear search."),
        ],
        """// Pseudocode for lower_bound. H is the header.
p = H
for level from top down to 0:
    while p.next[level] is not null and
          p.next[level].key < target:
        p = p.next[level]
    update[level] = p
return p.next[0]  // verify equality for exact search""",
        ("Level 2 has 12, 30. Level 1 has 5, 12, 24, 30. Level 0 has 5, 9, 12, 18, 24, 27, 30. Find 26 and give its insertion predecessors.", [
            "At level 2 move to 12. The next key 30 is too large, so record 12.",
            "At level 1 move to 24 and stop before 30. Record 24.",
            "At level 0 the successor of 24 is 27. Record 24 again. Since 27 differs from 26, exact search fails.",
            "A new tower occupying levels 0 and 1 would go after 24 on each, before 27 below and 30 above.",
        ]),
        ("Search for 17. Follow the search predecessors and check the final successor.", [
            (["H", "10", "25"], [0], "Begin at the level-2 header. Key 10 is smaller than 17."),
            (["H", "10", "25"], [1], "Move to 10. Key 25 would overshoot, so descend."),
            (["H", "4", "10", "15", "25"], [2], "At level 1 stay at 10. The next key 15 is small enough to follow."),
            (["H", "4", "10", "15", "25"], [3], "Record 15 before dropping to the base lane."),
            (["H", "4", "8", "10", "15", "17", "25"], [4], "At level 0 stop before 17 because the algorithm moves only past strictly smaller keys."),
            (["H", "4", "8", "10", "15", "17", "25"], [5], "Check the successor. Its key equals 17, so the search succeeds."),
        ]),
        [
            ("Which level must contain every key?", "Level 0. Higher levels may skip keys but a descent must eventually expose every candidate."),
            ("With independent promotion probability one half, how many of 1,024 base nodes are expected to reach level 3?", "A node needs three successful promotions, with probability 1/8. The expected count is 1,024/8 = 128, assuming the height limit allows level 3."),
            ("Why does a fixed maximum of two levels fail to guarantee logarithmic growth as n becomes arbitrarily large?", "With promotion probability one half, the highest lane still has about n/2 keys. A search near the end can visit a linear number of them. The available height must scale appropriately with n."),
        ],
    ),
    L(
        "Polynomial addition with linked lists",
        "A polynomial such as 7x¹⁰⁰⁰ + 2 has only two nonzero terms. A dense coefficient array reserves 1,001 slots. A sorted list can store only the terms that contribute.",
        [
            ("Choose a canonical form", "Store one coefficient and one nonnegative exponent per node. Require strictly decreasing exponents, combine terms of equal exponent and omit zero coefficients. The empty list represents the zero polynomial. These rules give each polynomial one standard form."),
            ("Merge by exponent", "Compare the two leading exponents. Copy the larger one and advance only that input. On a tie add the coefficients, append a term only when the sum is nonzero, and advance both inputs. Once either list ends, append the remainder of the other."),
            ("Preserve the result invariant", "After each comparison, the output contains all processed terms in decreasing order and every unprocessed exponent is smaller than the last one emitted. Maintain a result tail so appending takes O(1) time. Scanning for the tail after every insertion could make the algorithm quadratic."),
            ("Plan memory and arithmetic", "Inputs with m and n terms need O(m + n) time and at most m + n new nodes for a non-destructive sum. Check coefficient overflow before signed addition. If an allocation fails, destroy the partial output and return an error while leaving the inputs intact."),
        ],
        """// Pseudocode. emit appends a new node at the tail.
// On allocation or checked_add failure, release the partial sum.
while p exists and q exists:
    if p.exp > q.exp:
        emit(p.coeff, p.exp)
        p = p.next
    else if p.exp < q.exp:
        emit(q.coeff, q.exp)
        q = q.next
    else:
        c = checked_add(p.coeff, q.coeff)
        if c != 0: emit(c, p.exp)
        p = p.next
        q = q.next
copy each remaining term from p or q to the tail""",
        ("Add P = 5x⁶ + 3x² − 7 and Q = −5x⁶ + 2x³ − x² + 7.", [
            "The leading exponents match at 6. The coefficients 5 and −5 cancel, so emit nothing.",
            "Q's exponent 3 exceeds P's next exponent 2. Append 2x³ and advance Q.",
            "The two terms of degree 2 combine to (3 − 1)x² = 2x².",
            "The constants cancel. The final chain has two nodes, (2, 3) → (2, 2), where each pair stores coefficient then exponent.",
        ]),
        ("Merge 4x⁵ + 2x + 1 with 3x³ − 2x. Each frame shows the current input heads and output.", [
            (["P 4x⁵", "Q 3x³", "sum ∅"], [0], "Exponent 5 wins. Append 4x⁵ and advance P."),
            (["P 2x", "Q 3x³", "4x⁵"], [1], "Exponent 3 now wins. Append 3x³ and advance Q."),
            (["P 2x", "Q −2x", "4x⁵", "3x³"], [0, 1], "Both exponents are 1. The coefficients cancel. Advance both inputs without adding a zero term."),
            (["P 1", "Q ∅", "4x⁵", "3x³"], [0], "Q has ended. Copy the remaining constant from P."),
            (["4x⁵", "3x³", "1"], [0, 1, 2], "The result contains three nonzero terms in descending order."),
        ]),
        [
            ("Represent −3x⁴ + 8 using coefficient-exponent pairs.", "Use (−3, 4) → (8, 0) → NULL. The constant has exponent zero."),
            ("Add 2x³ + 5x to −2x³ + x² − 5x. How many result nodes are needed?", "The cubic terms and linear terms cancel. The result is x², represented by one node (1, 2)."),
            ("Why is O(m + n) time possible even when the highest exponent is one million?", "Only nonzero terms are stored. Every iteration consumes at least one term and each append takes constant time with a tail pointer, assuming fixed-width exponent and coefficient operations."),
        ],
    ),
    L(
        "Building stacks and queues from lists",
        "An editor needs undo history while a printer needs fair service. The same node type can support both. The difference comes from which end accepts a new item and which end releases it.",
        [
            ("Map the operations", "A stack exposes its most recent item. Push and pop at the head of a singly linked chain. A queue exposes its oldest item. Enqueue at the tail and dequeue at the head. With the right endpoints, both policies need a constant number of link changes per operation."),
            ("Maintain the empty state", "A linked queue is empty exactly when both front and back are NULL. The first enqueue establishes both pointers. The last dequeue must clear back as well as front, otherwise the next enqueue can write through a dangling tail."),
            ("Separate failure from payload", "Allocate before modifying the existing links. On allocation failure return false and leave the logical contents unchanged. On an empty pop or dequeue, report failure separately from the output value so legitimate values such as −1 remain representable."),
            ("Choose the representation", "A list grows one allocation at a time and has no fixed slot limit, but each node carries a pointer and allocation may fail. A preallocated array offers predictable storage and locality. For a queue, circular indexing avoids shifting every remaining item after a dequeue."),
        ],
        """#include <stdlib.h>
#include <stdbool.h>
typedef struct Node { int value; struct Node *next; } Node;
typedef struct { Node *front, *back; } Queue;

// Start with Queue q = {0}; drain before disposal.
bool enqueue(Queue *q, int x) {
    Node *p = malloc(sizeof *p);
    if (!p) return false;
    *p = (Node){x, NULL};
    if (q->back) q->back->next = p;
    else q->front = p;
    q->back = p;
    return true;
}

bool dequeue(Queue *q, int *out) {
    if (!q->front || !out) return false;
    Node *p = q->front;
    *out = p->value;
    q->front = p->next;
    if (!q->front) q->back = NULL;
    free(p);
    return true;
}""",
        ("A stack and queue both receive 8, 3, 5. Remove one item from each, add 9 and then empty both.", [
            "The stack head is 5, followed by 3 and 8. The queue front is 8, followed by 3 and 5.",
            "The first removals produce 5 from the stack and 8 from the queue.",
            "Push 9 at the stack head and enqueue 9 at the queue tail.",
            "Draining gives 9, 3, 8 from the stack and 3, 5, 9 from the queue. Each final removal restores an empty structure.",
        ]),
        ("Follow the front and back pointers through a queue that empties and is used again.", [
            (["F ∅", "B ∅"], [0, 1], "The queue starts empty."),
            (["F→A", "A→∅", "B→A"], [0, 2], "Enqueue A. Both endpoints refer to the new node."),
            (["F→A", "A→B", "B→∅", "back B"], [1, 3], "Enqueue B by extending A.next and updating the tail."),
            (["F→B", "B→∅", "back B"], [0], "Dequeue A. The front moves to B."),
            (["F ∅", "B ∅"], [0, 1], "Dequeue B. Clear both endpoints before releasing the last node."),
            (["F→C", "C→∅", "B→C"], [0, 2], "Enqueue C using the empty-queue case. No old node is accessed."),
        ]),
        [
            ("Where should a singly linked stack keep its top so that both push and pop are constant-time?", "At the head. Both insertion and removal there directly update the head link. Removing the tail would require finding its predecessor."),
            ("A linked queue contains only the value −1. How can a caller distinguish dequeuing that value from empty-queue failure?", "Return a separate Boolean success flag. A successful dequeue writes −1 and returns true. An empty dequeue returns false without supplying a value."),
            ("A programmer maintains only a front pointer and walks the list for each enqueue. How much time do n consecutive enqueues into an empty queue take?", "The traversals grow from zero to a length proportional to n. Their sum is Θ(n²). Keeping a back pointer reduces the total to Θ(n) link work."),
        ],
    ),
]
