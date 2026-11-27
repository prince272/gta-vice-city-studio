"""Evaluate current scope prerequisites and formal decisions for every entry point."""
from collections import defaultdict

from delivery_receipts import fingerprint, retained
from requirement_stages import targets


MAIN_MENU = "MENUPAGE_START_MENU"
VERIFIED = "Verified"


def dependency_order(screens):
    """Use source order among dependency-ready screens and reject broken graphs."""
    if MAIN_MENU not in screens:
        raise ValueError("Main Menu must be an applicable source screen")
    required = {}
    for name, screen in screens.items():
        declared = screen.get("deliveryDependencies", ())
        if (not isinstance(declared, (list, tuple)) or len(set(declared)) != len(declared)
                or set(declared) - screens.keys()):
            raise ValueError(f"Invalid delivery dependencies for {name}")
        required[name] = set(declared) | ({MAIN_MENU} if name != MAIN_MENU else set())
    ordered = []
    while remaining := required.keys() - set(ordered):
        ready = [name for name in remaining if required[name] <= set(ordered)]
        if not ready:
            raise ValueError("Screen delivery dependency cycle: " + ", ".join(sorted(remaining)))
        ordered.append(min(ready, key=lambda name: (screens[name].get("order")
                           if screens[name].get("order") is not None else float("inf"), name)))
    return ordered, required


def obligation_id(gate, screen, host, requirement):
    return f"{gate}/screen/{screen}/{host}/{requirement}" if screen else f"{gate}/product/{host}/{requirement}"


def obligation_contracts(snapshot, editors):
    """Preserve parent IDs and keep each applicable host independently testable."""
    scoped = defaultdict(dict)
    unknown = defaultdict(list)
    owners = defaultdict(set)
    for screen, editor in editors.items():
        for requirement in editor.get("requirements", {}).values():
            owners[requirement["original"]].add(screen)
    rows = snapshot["rows"]
    mappings = snapshot["coverage"]["requirements"]
    current_scope = snapshot["coverage"].get("specification") == snapshot["specification"]
    for key, row in rows.items():
        canonical = row.get("sameObligationAs")
        if canonical:
            if canonical not in rows or rows[canonical].get("sameObligationAs") or targets(key, row) != targets(canonical, rows[canonical]):
                raise ValueError(f"Invalid canonical obligation for {key}")
            continue
        mapping = mappings.get(key, {})
        delivery = mapping.get("delivery", {}) if current_scope and not row.get("stageReviewRequired") else {}
        for host in targets(key, row):
            if host in {"editor", "design"}:
                continue
            gate = "B" if host == "webZip" else "A"
            declaration = delivery.get(host, {})
            if (declaration and (declaration.get("assertions") != row.get("assertionHash")
                                 or not declaration.get("review"))):
                declaration = {}
            scope = declaration.get("scope")
            consumers = declaration.get("screens", [])
            if (not isinstance(consumers, list) or len(consumers) != len(set(consumers))
                    or set(consumers) - editors.keys()):
                raise ValueError(f"Invalid delivery scope for {key} on {host}")
            if scope == "product" and not consumers:
                selected = [None]
            elif scope in {"screen", "screen-and-product"} and consumers:
                selected = [*consumers, None] if scope == "screen-and-product" else consumers
            elif scope is None and not consumers:
                # Owner bindings and screen journeys make review of an unclassified
                # original mandatory for the known consumer. Unknown ownership also
                # remains a product-wide blocker until an explicit review exists.
                for screen in owners[key] | {None}:
                    stage = "play" if gate == "A" and screen else gate
                    unknown[stage, screen].append(f"{key} ({host})")
                continue
            else:
                raise ValueError(f"Invalid delivery scope for {key} on {host}")
            for screen in selected:
                stage = "play" if gate == "A" and screen else gate
                identity = obligation_id(stage, screen, host, key)
                if identity in scoped[stage, screen]:
                    raise ValueError(f"Duplicate delivery obligation {identity}")
                scoped[stage, screen][identity] = dict(requirement=key, host=host, blocker=mapping.get("blocker"))
    return scoped, unknown


def authored_release(authored):
    return dict(restored={k: authored["restored"][k] for k in ("sha256", "revision", "runtimeRevision", "base")},
                resources=authored["resources"])


def release_from_screens(screens):
    releases = [item.get("release") for item in screens]
    return releases[0] if releases and releases[0] and all(release == releases[0] for release in releases) else None


def verdict(receipt, prerequisites, contract, validate):
    blockers = prerequisites + contract["blockers"]
    record = dict(status="Incomplete", prerequisites=prerequisites, blockers=blockers,
                  obligations=contract["obligations"], missingMappings=contract["missingMappings"],
                  unreviewed=contract["unreviewed"],
                  contract=contract["identity"])
    if not receipt:
        return dict(record, status="Blocked" if prerequisites else "Ready" if not blockers else "Incomplete")
    status = receipt["status"]
    if status == VERIFIED:
        current = (not blockers and receipt.get("contract") == contract["identity"]
                   and receipt.get("prerequisites") == contract["inputs"] and validate(receipt))
        if current:
            return dict(record, status=VERIFIED, identity=receipt["identity"], release=receipt.get("release"),
                        attempt=receipt["attempt"], evidence=receipt["result"].get("evidence"))
        status = "Stale"
    observed = receipt.get("result", {}).get("observations", ()) if receipt.get("contract") == contract["identity"] else ()
    return dict(record, status=status, attempt=receipt.get("attempt"), history=receipt.get("identity"),
                observedWitnesses=observed,
                blockers=blockers + ([receipt["error"]] if receipt.get("error") else []))


class Delivery:
    def __init__(self, projection, snapshot, editors, decisions, handlers, built, missing_tests=()):
        self.root = snapshot["root"]
        self.snapshot = snapshot
        self.decisions = decisions
        self.handlers = handlers
        self.editors = editors
        self.order, dependencies = dependency_order({key: projection["screens"][key] for key in editors})
        self.scopes, self.unknown = obligation_contracts(snapshot, editors)
        self.decisions_by_scope = {}
        self.contracts = {}
        self.inventory_complete = projection.get("inventoryComplete") is True
        self.missing_tests = missing_tests
        self.active = None
        self.build_ready = built

        for screen in self.order:
            editor = editors[screen]
            predecessors = [name for name in self.order if name in dependencies[screen]]
            blockers = [] if editor["status"] == VERIFIED else [
                f"{screen} formal stopped-editor acceptance is {editor['status']}.", *editor["blockers"]]
            blockers += [f"{name} must complete embedded Play verification." for name in predecessors
                         if self.get("play", name)["status"] != VERIFIED]
            if not built:
                blockers.append("Build the current renderer and embedded runtime.")
            inputs = dict(editor=editor.get("identity"), predecessors=self.identities("play", predecessors))
            self.evaluate("play", screen, blockers, inputs)
        self.active = next((name for name in self.order if self.get("play", name)["status"] != VERIFIED
                            and all(self.get("play", dep)["status"] == VERIFIED for dep in dependencies[name])), None)
        if self.active is None:
            self.active = next((name for name in self.order if self.get("play", name)["status"] != VERIFIED), None)

        accepted_play = [self.get("play", name) for name in self.order]
        release = release_from_screens(accepted_play)
        shared = snapshot["sharedEditor"]
        blockers = [f"{name} embedded Play verification is {decision['status']}."
                    for name, decision in zip(self.order, accepted_play)
                    if decision["status"] != VERIFIED]
        if not blockers and not release:
            blockers.append("Reconcile compatible authored, engine, resource, build and host identities across screens.")
        blockers.extend(shared["blockers"])
        if not self.inventory_complete:
            blockers.append("Finish reviewing product inventory and applicability.")
        a_inputs = dict(embeddedPlay=self.identities("play", self.order), sharedEditor=shared.get("identity"), release=release)
        self.evaluate("A", None, blockers, a_inputs)

        a = self.get("A")
        self.current_package = handlers.package(self.root, a) if a["status"] == VERIFIED else None
        for screen in self.order:
            inputs = dict(productA=a.get("identity"), embeddedPlay=self.get("play", screen).get("identity"),
                          release=a.get("release"), selectedPackage=self.current_package)
            self.evaluate("B", screen, [], inputs, deferred=a["status"] != VERIFIED)
        accepted_b = [self.get("B", name) for name in self.order]
        blockers = [f"{name} browser coverage is {decision['status']}." for name, decision in zip(self.order, accepted_b)
                    if decision["status"] != VERIFIED]
        package = release_from_screens(accepted_b)
        if not blockers and not package:
            blockers.append("Verify every screen against the same extracted Web ZIP.")
        b_inputs = dict(productA=a.get("identity"), screens=self.identities("B", self.order),
                        release=a.get("release"), package=package, selectedPackage=self.current_package)
        self.evaluate("B", None, blockers, b_inputs, deferred=a["status"] != VERIFIED)
        b = self.get("B")
        final_inputs = {gate: item.get("identity") for gate, item in (("A", a), ("B", b))}
        receipt = self.decisions.read("final")
        final_blockers = [f"Whole-product Gate {gate} is {item['status']}."
                          for gate, item in (("A", a), ("B", b)) if item["status"] != VERIFIED]
        status = receipt.get("status", "Incomplete" if final_blockers else "Ready")
        if status == VERIFIED and (final_blockers or receipt.get("prerequisites") != final_inputs
                                   or not retained(self.root, receipt.get("evidence"))):
            status = "Stale"
        self.final = dict(status=status, blockers=final_blockers, prerequisites=final_inputs)

    def identities(self, gate, screens):
        return {name: self.get(gate, name).get("identity") for name in screens}

    def get(self, gate, screen=None):
        return self.decisions_by_scope[gate, screen]

    def evaluate(self, gate, screen, prerequisites, inputs, *, deferred=False):
        obligations = self.scopes[gate, screen] | self.handlers.mandatory(gate, screen)
        registrations = self.handlers.registrations(gate, screen)
        missing = sorted(obligations.keys() - registrations.keys())
        unreviewed = sorted(self.unknown[gate, screen])
        stage_name = "embedded Play" if gate == "play" else f"Gate {gate}"
        blockers = [f"Review {len(unreviewed)} unresolved {stage_name} requirement scopes."] if unreviewed else []
        if missing:
            blockers.append(f"Missing executable mappings for {len(missing)} mandatory obligations.")
        if not obligations:
            blockers.append(f"The mandatory {stage_name} obligation set is empty or unreviewed.")
        if self.missing_tests:
            blockers.append("Unregistered tests: " + ", ".join(self.missing_tests))
        blockers.extend(f"{key}: {entry['blocker']}" for key, entry in obligations.items() if entry.get("blocker"))
        candidate = self.snapshot["browserCandidate"] if gate == "B" else self.snapshot["candidate"]
        contract = dict(obligations=sorted(obligations), missingMappings=missing, unreviewed=unreviewed,
                        blockers=blockers, inputs=inputs, registrations=registrations, candidate=candidate)
        contract["identity"] = fingerprint(contract)
        self.contracts[gate, screen] = contract
        receipt = self.decisions.read(gate, screen)
        if deferred:
            record = dict(status="Deferred", prerequisites=["Current whole-product Gate A is required."],
                          blockers=["Current whole-product Gate A is required."], obligations=sorted(obligations),
                          missingMappings=missing, unreviewed=unreviewed, history=receipt.get("identity"))
        else:
            record = verdict(receipt, prerequisites, contract,
                             lambda item: self.validate(gate, screen, item))
        self.decisions_by_scope[gate, screen] = record

    def validate(self, gate, screen, receipt):
        try:
            result = receipt["result"]
            contract = self.contracts[gate, screen]
            required = set(contract["obligations"])
            observations = result["observations"]
            return bool(required and result.get("simulated") is not True
                        and result.get("attempt") == receipt["attempt"]
                        and (screen is not None or receipt.get("status") != VERIFIED
                             or self.shared_proof(gate, receipt))
                        and len(set(observations)) == len(observations) and required <= set(observations)
                        and retained(self.root, result["evidence"])
                        and receipt.get("release") == self.release(gate, screen, result)
                        and self.handlers.validate(gate, screen, result, self))
        except (KeyError, OSError, TypeError, ValueError):
            return False

    def shared_proof(self, gate, receipt):
        shared = self.decisions.read("shared" + gate)
        return (shared.get("identity") == receipt.get("shared") and shared.get("status") == VERIFIED
                and shared.get("contract") == receipt["contract"] and shared.get("parent") == receipt["attempt"]
                and shared.get("observations") == receipt["result"]["observations"]
                and shared.get("evidence") == receipt["result"]["evidence"])

    def release(self, gate, screen, result):
        if gate == "B":
            return result["package"]
        if screen:
            identity = result["identity"]
            return dict(authored=authored_release(self.editors[screen]["authored"]), runtime=identity["release"],
                        host=identity["host"])
        return self.contracts[gate, screen]["inputs"]["release"]

    def execution_blockers(self, gate, screen):
        decision = self.get(gate, screen)
        if gate == "play" and self.active not in (None, screen) and decision["status"] != VERIFIED:
            return [f"{self.active} is active until its embedded Play verification is current."]
        if self.missing_tests:
            return ["Register all executable tests before formal verification."]
        return decision["prerequisites"]
